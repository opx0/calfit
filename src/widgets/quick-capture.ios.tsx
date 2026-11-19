import { HStack, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

import type { QuickCaptureProps } from './quick-capture';

const QuickCapture = (props: QuickCaptureProps, _environment: WidgetEnvironment) => {
  'widget';
  return <VStack modifiers={[containerBackground(PlatformColor('systemBackground'), 'widget'), padding({ all: 16 }), widgetURL('calfit://?capture=1')]}>
    <Text modifiers={[font({ weight: 'bold', size: 12 }), foregroundStyle('#264534')]}>{props.title}</Text>
    <Text modifiers={[font({ weight: 'semibold', size: 19 }), foregroundStyle('#20271E')]}>What did you eat?</Text>
    <HStack>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#73766D')]}>◉ Photo</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#73766D')]}>● Voice</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#73766D')]}>Aa Text</Text>
    </HStack>
  </VStack>;
};

export default createWidget('QuickCapture', QuickCapture, { title: 'A little food note' });
