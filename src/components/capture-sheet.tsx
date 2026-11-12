import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon, type AppIconProps } from '@/components/app-icon';
import { captureQuantity, cloneCaptureDraft, createBrowserVoiceRecorder, createCaptureSession, reviewedSnapshot, type CaptureOperation } from '@/lib/capture-session';
import { interpretAudio, interpretMeal } from '@/lib/interpret-meal';
import { MealDraftSchema, totals, type FoodItem, type MealDraft } from '@/lib/nutrition';
import { palette } from '@/lib/theme';

type Props = { visible: boolean; initialDraft?: MealDraft | null; onClose: () => void; onSave: (draft: MealDraft, photoUri: string | null) => Promise<void> };
type Photo = { uri: string; data: string; mimeType: string };
type Source = { kind: 'voice' | 'description' | 'repeat'; description?: string; photoUri?: string };
let microphoneCleanup: Promise<void> = Promise.resolve();

export function CaptureSheet({ visible, ...props }: Props) {
  // Each opening owns a recorder and a session; prop rerenders cannot replace an edited repeat.
  return visible ? <CaptureSessionView {...props} /> : null;
}

function CaptureSessionView({ initialDraft, onClose, onSave }: Omit<Props, 'visible'>) {
  const [session] = useState(createCaptureSession);
  const [browserVoice] = useState(createBrowserVoiceRecorder);
  const [browserSeconds, setBrowserSeconds] = useState(0);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [draft, setDraft] = useState<MealDraft | null>(() => initialDraft ? cloneCaptureDraft(initialDraft) : null);
  const [quantities, setQuantities] = useState<string[]>(() => initialDraft?.items.map((item) => String(item.quantity)) ?? []);
  const [source, setSource] = useState<Source | null>(() => initialDraft ? { kind: 'repeat' } : null);
  const [phase, setPhase] = useState<CaptureOperation | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [validation, setValidation] = useState<string[]>([]);
  const [quantityBlurred, setQuantityBlurred] = useState<Record<number, boolean>>({});
  const fields = useRef<Record<string, TextInputInstance | null>>({});
  const scroll = useRef<ScrollViewInstance>(null);
  const confirming = useRef(false);
  const recorderTask = useRef<Promise<void> | null>(null);
  const prepared = useRef(false);
  const recordingTicket = useRef<ReturnType<typeof session.begin>>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, (event) => {
    const ticket = recordingTicket.current;
    if (!ticket || !session.isCurrent(ticket) || ticket.kind !== 'recording' || (!event.hasError && !event.isFinished)) return;
    session.transition(ticket, 'recordStop'); setPhase('recordStop');
    prepared.current = false;
    recorderTask.current = (async () => {
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      if (!session.isCurrent(ticket)) return;
      if (event.url) {
        setAudioUri(event.url);
        setStatus('Recording stopped. Your captured audio is ready to review.');
      } else {
        setError('Recording was interrupted. Try Voice again or type your meal instead.');
      }
      session.finish(ticket); setPhase(null);
    })();
  });
  const recording = useAudioRecorderState(recorder);

  useLayoutEffect(() => {
    session.activate();
    return () => {
      session.dispose();
      browserVoice.dispose();
      const pending = recorderTask.current;
      const previousCleanup = microphoneCleanup;
      // Serialize the old microphone teardown before a reopened sheet can start another recorder.
      microphoneCleanup = (async () => {
        await previousCleanup;
        await pending?.catch(() => {});
        if (prepared.current) {
          try { await recorder.stop(); } catch { /* The hook may already have released its recorder. */ }
          prepared.current = false;
          await setAudioModeAsync({ allowsRecording: false });
        }
      })().catch(() => {});
    };
  }, [browserVoice, recorder, session]);

  useEffect(() => {
    const message = error || validation.join(' ') || status;
    if (Platform.OS === 'ios' && message) AccessibilityInfo.announceForAccessibility(message);
  }, [error, status, validation]);

  const locked = phase !== null;
  const saving = phase === 'save';
  const isRecording = phase === 'recording';
  const recordingReady = phase === 'recordReady';
  useEffect(() => {
    if (Platform.OS !== 'web' || !isRecording) return;
    const started = Date.now();
    const interval = setInterval(() => setBrowserSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(interval);
  }, [isRecording]);
  const inputLocked = (locked && phase !== 'analysis') || !!audioUri;

  function inputChanged(change: () => void) {
    if (!session.changeInput()) return;
    change();
    setPhase(null);
    setDraft(null);
    setSource(null);
    setError('');
    setStatus('');
    setValidation([]);
    setQuantityBlurred({});
  }

  function dismiss() {
    if (!session.dismiss()) {
      setStatus('Saving your meal. Please wait before closing so you know whether it was saved.');
      return;
    }
    onClose();
  }

  function requestClose() {
    if (session.operation === 'save') {
      setStatus('Saving your meal. Please wait before closing so you know whether it was saved.');
      return;
    }
    if (confirming.current) return;
    if (!text.trim() && !photo && !audioUri && !draft && !isRecording && phase !== 'recordStart' && phase !== 'recordReady' && phase !== 'recordStop') {
      dismiss();
      return;
    }
    confirming.current = true;
    if (Platform.OS === 'web') {
      const discard = window.confirm('Discard this unsaved meal? Your description, media and review edits will be lost.');
      confirming.current = false;
      if (discard) dismiss();
    } else {
      Alert.alert('Discard unsaved meal?', 'Your description, media and review edits will be lost.', [
        { text: 'Keep editing', style: 'cancel', onPress: () => { confirming.current = false; } },
        { text: 'Discard meal', style: 'destructive', onPress: () => { confirming.current = false; dismiss(); } },
      ], { cancelable: true, onDismiss: () => { confirming.current = false; } });
    }
  }

  async function photoAction(camera: boolean) {
    const ticket = session.begin('picker');
    if (!ticket) return;
    setPhase('picker'); setError(''); setStatus('');
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!session.isCurrent(ticket)) return;
        if (!permission.granted) throw new Error('Camera access is off. You can choose Photos or type your meal instead. To use the camera, allow access in Settings.');
      }
      if (!session.isCurrent(ticket)) return;
      const options: ImagePicker.ImagePickerOptions = { base64: true, quality: 0.8, mediaTypes: ['images'] };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (!session.isCurrent(ticket) || result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64) throw new Error('This photo could not be read. Choose another photo or type your meal instead.');
      setPhoto({ uri: asset.uri, data: asset.base64, mimeType: asset.mimeType ?? 'image/jpeg' });
    } catch (cause) {
      if (session.isCurrent(ticket)) setError(cause instanceof Error ? cause.message : 'Could not open photos. You can type your meal instead.');
    } finally {
      if (session.finish(ticket)) setPhase(null);
    }
  }

  function toggleBrowserRecording() {
    const current = recordingTicket.current;
    if (current && session.isCurrent(current) && current.kind === 'recordReady') {
      session.transition(current, 'recording'); setBrowserSeconds(0); setPhase('recording'); setStatus('');
      void browserVoice.start().then((uri) => {
        if (!session.isCurrent(current)) return;
        setAudioUri(uri); setStatus('Recording ready. Tap Review estimate to send it for analysis.');
        session.finish(current); setPhase(null);
      }).catch((cause) => {
        if (!session.isCurrent(current)) return;
        browserVoice.dispose();
        setError(cause instanceof Error ? cause.message : 'Could not record. Type your meal instead.');
        session.finish(current); setPhase(null);
      });
      return;
    }
    if (current && session.isCurrent(current) && current.kind === 'recording') {
      session.transition(current, 'recordStop'); setPhase('recordStop');
      try { browserVoice.stop(); } catch {
        browserVoice.dispose(); session.finish(current); setPhase(null);
        setError('Could not finish the recording. Try Voice again or type your meal.');
      }
      return;
    }
    const ticket = session.begin('recordStart');
    if (!ticket) return;
    recordingTicket.current = ticket;
    setPhase('recordStart'); setError(''); setStatus('');
    void browserVoice.prepare(ticket.controller.signal).then((ready) => {
      if (!ready || !session.isCurrent(ticket)) return;
      session.transition(ticket, 'recordReady'); setPhase('recordReady');
      setStatus('Microphone ready. Tap Start recording when ready. No audio has been recorded or sent.');
    }).catch(() => {
      if (!session.isCurrent(ticket)) return;
      browserVoice.dispose(); session.finish(ticket); setPhase(null);
      setError('Could not access your microphone. Allow access in browser settings, or type your meal instead.');
    });
  }

  function toggleRecording() {
    if (Platform.OS === 'web') { toggleBrowserRecording(); return; }
    if (session.operation === 'recording') {
      const ticket = recordingTicket.current;
      if (!ticket || !session.transition(ticket, 'recordStop')) return;
      setPhase('recordStop');
      recorderTask.current = (async () => {
        try {
          await recorder.stop();
          prepared.current = false;
          const uri = recorder.uri;
          await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
          if (!session.isCurrent(ticket)) return;
          if (!uri) throw new Error('No recording was captured. Try Voice again or type your meal.');
          setAudioUri(uri);
          setStatus('Recording ready. Tap Review estimate to send it for analysis.');
          session.finish(ticket); setPhase(null);
        } catch {
          if (!session.isCurrent(ticket)) return;
          if (prepared.current) {
            session.transition(ticket, 'recording'); setPhase('recording');
            setError('Could not stop the microphone. Tap Stop recording again, or close and discard.');
          } else {
            session.finish(ticket); setPhase(null);
            setError('Could not finish the recording. Try Voice again or type your meal.');
          }
        }
      })();
      return;
    }
    const ticket = session.begin('recordStart');
    if (!ticket) return;
    recordingTicket.current = ticket;
    setPhase('recordStart'); setError(''); setStatus('');
    const previousCleanup = microphoneCleanup;
    recorderTask.current = (async () => {
      try {
        await previousCleanup;
        if (!session.isCurrent(ticket)) return;
        const permission = await AudioModule.getRecordingPermissionsAsync();
        if (!session.isCurrent(ticket)) return;
        if (!permission.granted) {
          const requested = await AudioModule.requestRecordingPermissionsAsync();
          if (!session.isCurrent(ticket)) return;
          if (!requested.granted) throw new Error('Microphone access is off. Type your meal instead, or allow microphone access in Settings.');
          setStatus('Microphone access allowed. Tap Voice again to start recording.');
          session.finish(ticket); setPhase(null);
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        prepared.current = true;
        if (!session.isCurrent(ticket)) return;
        await recorder.prepareToRecordAsync();
        if (!session.isCurrent(ticket)) return;
        recorder.record();
        session.transition(ticket, 'recording'); setPhase('recording');
      } catch (cause) {
        if (prepared.current) {
          try { await recorder.stop(); } catch {}
          prepared.current = false;
          await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        }
        if (!session.isCurrent(ticket)) return;
        setError(cause instanceof Error ? cause.message : 'Could not record audio. Type your meal instead.');
        session.finish(ticket); setPhase(null);
      }
    })();
  }

  async function analyze() {
    if (!text.trim() && !photo && !audioUri) return;
    const ticket = session.begin('analysis');
    if (!ticket) return;
    const nextSource: Source = audioUri ? { kind: 'voice' } : { kind: 'description', description: text.trim(), photoUri: photo?.uri };
    setPhase('analysis'); setError(''); setStatus('');
    try {
      const result = audioUri
        ? await interpretAudio(audioUri, ticket.controller.signal)
        : await interpretMeal({ text, image: photo ? { data: photo.data, mimeType: photo.mimeType } : undefined }, ticket.controller.signal);
      if (!session.isCurrent(ticket)) return;
      const checked = MealDraftSchema.parse(result);
      setDraft(checked); setQuantities(checked.items.map((item) => String(item.quantity)));
      setSource(nextSource); setValidation([]); setQuantityBlurred({});
      setStatus('Estimate ready to review. Not saved yet.');
      scroll.current?.scrollTo({ y: 0, animated: false });
    } catch (cause) {
      if (session.isCurrent(ticket)) setError(`${cause instanceof Error ? cause.message : 'Meal analysis is unavailable.'} Your input has been kept. Analysis needs an internet connection; retry when connected or change your input.`);
    } finally {
      if (session.finish(ticket)) setPhase(null);
    }
  }

  async function save() {
    if (!draft) return;
    const ticket = session.begin('save');
    if (!ticket) return;
    const snapshot = reviewedSnapshot(draft, quantities);
    if (!snapshot.success) {
      session.finish(ticket); setValidation(snapshot.errors);
      const invalidIndex = draft.items.findIndex((item, index) => !item.name.trim() || item.name.trim().length > 120 || !item.portion.trim() || item.portion.trim().length > 120 || captureQuantity(quantities[index]) === null);
      const invalidItem = draft.items[invalidIndex];
      const key = !draft.title.trim() || draft.title.trim().length > 120 ? 'title'
        : invalidItem && (!invalidItem.name.trim() || invalidItem.name.trim().length > 120) ? `name-${invalidIndex}`
        : invalidItem && (!invalidItem.portion.trim() || invalidItem.portion.trim().length > 120) ? `portion-${invalidIndex}`
        : invalidIndex >= 0 ? `quantity-${invalidIndex}` : 'title';
      fields.current[key]?.focus();
      return;
    }
    setPhase('save'); setError(''); setStatus('Saving your meal…'); setValidation([]);
    try {
      await onSave(snapshot.draft, source?.kind === 'description' ? source.photoUri ?? null : null);
    } catch {
      if (session.finish(ticket)) {
        setPhase(null); setStatus('');
        setError('Could not save this meal. Your review edits are still here. Try Save meal again.');
      }
      return;
    }
    if (!session.commit(ticket)) return;
    // No ancillary memory or recorder cleanup can turn a committed meal into a save error.
    onClose();
  }

  function updateItem(index: number, change: Partial<FoodItem>) {
    if (session.operation || !draft) return;
    setDraft({ ...draft, items: draft.items.map((item, i) => i === index ? { ...item, ...change } : item) });
    setValidation([]);
  }

  function changeQuantity(index: number, value: string) {
    if (session.operation || !draft) return;
    setQuantities((current) => current.map((quantity, i) => i === index ? value : quantity));
    const quantity = captureQuantity(value);
    if (quantity !== null) updateItem(index, { quantity });
    setValidation([]);
  }

  const displayedPhoto = draft ? source?.photoUri : !audioUri ? photo?.uri : undefined;
  const sum = draft ? totals(draft.items) : null;
  const progress = phase === 'analysis' ? 'Preparing your estimate…' : phase === 'recordStart' ? 'Preparing microphone…' : phase === 'recordStop' ? 'Finishing recording…' : phase === 'picker' ? 'Choosing a photo…' : '';
  const content = <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView ref={scroll} style={styles.flex} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}><Text accessibilityRole="header" style={styles.title}>{draft ? 'Review meal' : 'Log a meal'}</Text>{draft ? <Text style={styles.meta}>Not saved yet · saves to today</Text> : null}</View>
        <CaptureButton label="Close" icon="close" onPress={requestClose} />
      </View>
      {displayedPhoto ? <View style={styles.photoRow}>
        <Image source={{ uri: displayedPhoto }} style={styles.photo} accessibilityLabel="Attached meal photo" />
        <View style={styles.flex}><Text style={styles.body}>Photo attached</Text>{!draft ? <CaptureButton label="Remove photo" icon="trash" disabled={locked} onPress={() => inputChanged(() => setPhoto(null))} /> : null}</View>
      </View> : null}
      {!draft ? <>
        <Text style={styles.label}>Describe your meal</Text>
        <TextInput accessibilityLabel="Describe your meal" multiline maxLength={2000} placeholder="A bowl of dal, two rotis, and chai…" placeholderTextColor={palette.muted} value={text} editable={!inputLocked} onChangeText={(value) => inputChanged(() => setText(value))} style={[styles.input, styles.description]} textAlignVertical="top" />
        <Text style={styles.disclosure}>To estimate, Calfit sends your input, photo or audio and dietary preferences, intention and food-memory context to Gemini via the analysis service. Saved meals are stored locally. Nothing is saved until you confirm.</Text>
        <View style={styles.actions}>
          <CaptureButton label="Camera" icon="camera" disabled={locked || !!audioUri} onPress={() => photoAction(true)} />
          <CaptureButton label="Photos" icon="photo" disabled={locked || !!audioUri} onPress={() => photoAction(false)} />
          <CaptureButton label={isRecording ? 'Stop recording' : recordingReady ? 'Start recording' : 'Voice'} icon={isRecording ? 'stop' : 'microphone'} disabled={(locked && !isRecording && !recordingReady) || !!audioUri} onPress={toggleRecording} />
        </View>
        {isRecording ? <Text accessibilityLiveRegion="polite" style={styles.recording}>Recording · {Platform.OS === 'web' ? browserSeconds : Math.floor(recording.durationMillis / 1000)} seconds. Stop recording before reviewing.</Text> : null}
        {audioUri ? <View style={styles.notice}><Text style={styles.body}>Voice recording ready</Text><Text style={styles.meta}>Voice is estimated on its own. Your typed description and photo are kept but are not sent or saved with this voice estimate.</Text><CaptureButton label="Remove recording" icon="trash" disabled={locked} onPress={() => inputChanged(() => setAudioUri(null))} /></View> : null}
        {!text.trim() && !photo && !audioUri && !isRecording ? <Text style={styles.meta}>Add a description, photo or voice recording to review an estimate.</Text> : null}
      </> : <>
        <Text style={styles.meta}>{source?.kind === 'repeat' ? 'From a previous meal · existing estimates · no new analysis or photo' : source?.kind === 'voice' ? 'Source: your voice recording' : `Source: ${source?.description || 'your attached photo'}`}</Text>
        <Text style={styles.label}>Meal title</Text>
        <TextInput ref={(node) => { fields.current.title = node; }} accessibilityLabel="Meal title" value={draft.title} editable={!saving} onChangeText={(title) => { if (!session.operation) { setDraft({ ...draft, title }); setValidation([]); } }} style={styles.input} />
        <Text style={styles.note}>Estimated portions. Adjust anything that looks off.</Text>
        {draft.note ? <Text style={styles.note}>{draft.note}</Text> : null}
        <Text style={styles.meta}>Reference portion is a label for one unit. Changing its text or the food name does not recalculate nutrition. Use Quantity to multiply the estimate. Edits apply to this entry only.</Text>
        {draft.items.map((item, index) => {
          const validQuantity = captureQuantity(quantities[index]);
          return <View key={index} style={styles.foodRow}>
            <Text style={styles.label}>Food name</Text>
            <TextInput ref={(node) => { fields.current[`name-${index}`] = node; }} accessibilityLabel={`Food name for item ${index + 1}`} value={item.name} editable={!saving} onChangeText={(name) => updateItem(index, { name })} style={styles.input} />
            <Text style={styles.calories}>About {Math.round(item.calories * item.quantity)} kcal</Text>
            <Text style={styles.label}>Reference portion</Text>
            <TextInput ref={(node) => { fields.current[`portion-${index}`] = node; }} accessibilityLabel={`${item.name} reference portion`} value={item.portion} editable={!saving} onChangeText={(portion) => updateItem(index, { portion })} style={styles.input} />
            <Text style={styles.label}>Quantity (multiplier)</Text>
            <View style={styles.quantityRow}>
              <CaptureButton label="Less" accessibilityLabel={`Less ${item.name}`} icon="minus" disabled={saving || validQuantity === null || validQuantity <= 0.25} onPress={() => changeQuantity(index, String(item.quantity - 0.25))} />
              <TextInput ref={(node) => { fields.current[`quantity-${index}`] = node; }} accessibilityLabel={`${item.name} quantity multiplier`} keyboardType="decimal-pad" value={quantities[index]} editable={!saving} onChangeText={(value) => changeQuantity(index, value)} onBlur={() => setQuantityBlurred((current) => ({ ...current, [index]: true }))} style={[styles.input, styles.quantity]} />
              <CaptureButton label="More" accessibilityLabel={`More ${item.name}`} icon="add" disabled={saving || validQuantity === null || validQuantity >= 20} onPress={() => changeQuantity(index, String(item.quantity + 0.25))} />
            </View>
            <Text style={styles.meta}>0.25–20, in quarter steps (for example 0.5, 1 or 1.25).</Text>
            {quantityBlurred[index] && validQuantity === null ? <Text style={styles.error}>Enter a quantity from 0.25 to 20 in steps of 0.25. Totals still use the last valid quantity.</Text> : null}
            <View style={styles.macros}><Text style={styles.meta}>Protein {Math.round(item.protein * item.quantity)} g</Text><Text style={styles.meta}>Carbs {Math.round(item.carbs * item.quantity)} g</Text><Text style={styles.meta}>Fat {Math.round(item.fat * item.quantity)} g</Text></View>
            <CaptureButton label="Remove item" accessibilityLabel={`Remove item ${item.name}`} icon="trash" disabled={saving} onPress={() => {
              if (session.operation) return;
              setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) });
              setQuantities((current) => current.filter((_, i) => i !== index)); setQuantityBlurred({}); setValidation([]);
            }} />
          </View>;
        })}
        {!draft.items.length ? <Text style={styles.error}>This meal needs at least one item. Change input to request a new estimate.</Text> : null}
        <CaptureButton label="Change input" icon="previous" disabled={saving} onPress={() => inputChanged(() => {})} />
        <View style={styles.totalLine}><Text style={styles.label}>Estimated total</Text><Text style={styles.total}>About {sum?.calories} kcal · {Math.round(sum?.protein ?? 0)} g protein</Text></View>
      </>}
      <View style={styles.footer}>
        {progress ? <View style={styles.progress}><ActivityIndicator color={palette.forest} /><Text style={styles.body}>{progress}</Text></View> : null}
        <Text accessibilityLiveRegion="polite" style={styles.meta}>{status}</Text>
        <View accessibilityLiveRegion="polite">{error ? <Text style={styles.error}>{error}</Text> : null}{validation.map((message, index) => <Text key={index} style={styles.error}>{message}</Text>)}</View>
        {phase === 'analysis' ? <CaptureButton label="Cancel analysis" icon="stop" onPress={() => inputChanged(() => {})} /> : null}
        <CaptureButton primary label={saving ? 'Saving meal…' : draft ? 'Save meal' : 'Review estimate'} icon={draft ? 'check' : 'next'} disabled={locked || (!draft && !text.trim() && !photo && !audioUri)} onPress={draft ? save : analyze} />
        <Text style={styles.meta}>Nothing is saved until you confirm. Analysis requires a network connection.</Text>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;

  if (Platform.OS === 'web') return <WebCaptureDialog onRequestClose={requestClose}>{content}</WebCaptureDialog>;
  return <Modal visible animationType="none" presentationStyle="fullScreen" allowSwipeDismissal={false} onRequestClose={requestClose} accessibilityLabel={draft ? 'Review meal' : 'Log a meal'}>
    <SafeAreaProvider><SafeAreaView style={styles.page} edges={['top', 'right', 'bottom', 'left']}>{content}</SafeAreaView></SafeAreaProvider>
  </Modal>;
}

function WebCaptureDialog({ children, onRequestClose }: { children: ReactNode; onRequestClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const unmounting = useRef(false);
  const cancelHandled = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    unmounting.current = false;
    dialog?.showModal();
    return () => { unmounting.current = true; dialog?.close(); };
  }, []);
  return <>
    <style>{`.calfit-capture-dialog{box-sizing:border-box;border:0;border-radius:16px;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px);background:${palette.surface};color:${palette.ink};width:calc(100% - 24px);max-width:520px;height:calc(100dvh - 24px);max-height:calc(100dvh - 24px);overscroll-behavior:contain}.calfit-capture-dialog[open]{display:flex;flex-direction:column}.calfit-capture-dialog::backdrop{background:rgba(33,29,43,.4);overflow:hidden;overscroll-behavior:contain}.calfit-capture-dialog :focus-visible{outline:2px solid ${palette.forest};outline-offset:3px}`}</style>
    <dialog ref={ref} className="calfit-capture-dialog" aria-label="Meal capture and review" {...{ closedby: 'closerequest' }} onCancel={(event) => { event.preventDefault(); cancelHandled.current = true; onRequestClose(); }} onClose={() => {
      // Some browsers force-close on repeated Escape; keep the same discard/save guard.
      if (!unmounting.current && ref.current && !ref.current.open) {
        ref.current.showModal();
        if (!cancelHandled.current) onRequestClose();
        cancelHandled.current = false;
      }
    }}>{children}</dialog>
  </>;
}

function CaptureButton({ label, accessibilityLabel, icon, disabled = false, primary = false, onPress }: { label: string; accessibilityLabel?: string; icon?: AppIconProps['name']; disabled?: boolean; primary?: boolean; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  const color = disabled ? palette.disabledInk : primary ? palette.surface : palette.forest;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.button, primary && styles.primary, disabled && styles.disabled, pressed && !disabled && styles.pressed, focused && styles.focused]}>
    {icon ? <AppIcon name={icon} color={color} /> : null}<Text style={[styles.buttonText, { color }]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, page: { flex: 1, backgroundColor: palette.surface },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24, width: '100%', maxWidth: 520, alignSelf: 'center' },
  heading: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 24 }, headingCopy: { flex: 1, minWidth: 160 },
  title: { color: palette.ink, fontSize: 32, lineHeight: 37, fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', web: 'Georgia, serif' }) },
  body: { color: palette.ink, fontSize: 16, lineHeight: 23, flexShrink: 1 }, label: { color: palette.ink, fontSize: 16, lineHeight: 23, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  meta: { color: palette.muted, fontSize: 13, lineHeight: 18, marginTop: 8 },
  input: { minHeight: 48, borderWidth: 1, borderColor: palette.edge, backgroundColor: palette.surface, borderRadius: 12, padding: 12, color: palette.ink, fontSize: 16, lineHeight: 23 }, description: { minHeight: 112 },
  disclosure: { color: palette.muted, fontSize: 13, lineHeight: 18, marginTop: 16, marginBottom: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 },
  button: { minHeight: 48, minWidth: 48, borderRadius: 12, borderWidth: 1, borderColor: palette.edge, paddingHorizontal: 12, paddingVertical: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, lineHeight: 20, fontWeight: '600', flexShrink: 1 },
  primary: { minHeight: 52, backgroundColor: palette.forest, borderColor: palette.forest }, disabled: { backgroundColor: palette.disabled, borderColor: palette.disabled }, pressed: { borderColor: palette.forest }, focused: { borderColor: palette.forest, borderWidth: 2 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }, photo: { width: 64, height: 64, borderRadius: 12 },
  notice: { backgroundColor: palette.sage, padding: 16, borderRadius: 16, gap: 8, marginTop: 12 }, recording: { color: palette.danger, fontSize: 16, lineHeight: 23, marginTop: 12 },
  note: { color: palette.muted, fontSize: 16, lineHeight: 23, marginTop: 12 }, foodRow: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: palette.line },
  calories: { color: palette.ink, fontSize: 15, lineHeight: 20, marginTop: 8, fontVariant: ['tabular-nums'] }, quantityRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, quantity: { minWidth: 72, flexGrow: 1, textAlign: 'center' },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 12 }, totalLine: { marginTop: 16, borderTopWidth: 1, borderTopColor: palette.line, paddingTop: 8 }, total: { color: palette.ink, fontSize: 18, lineHeight: 24, fontWeight: '600' },
  footer: { marginTop: 24, gap: 12 }, error: { color: palette.danger, fontSize: 13, lineHeight: 18, marginVertical: 8 }, progress: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
