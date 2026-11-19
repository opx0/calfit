import { HStack, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import { PlatformColor } from 'react-native';

import type { DailyGlanceProps } from './daily-glance';

const DailyGlance = (props: DailyGlanceProps, _environment: WidgetEnvironment) => {
  'widget';
  return <VStack modifiers={[containerBackground(PlatformColor('systemBackground'), 'widget'), padding({ all: 16 }), widgetURL('calfit://')]}>
    <Text modifiers={[font({ weight: 'bold', size: 12 }), foregroundStyle('#264534')]}>TODAY · CALFIT</Text>
    <HStack>
      <Text modifiers={[font({ weight: 'bold', size: 30 }), foregroundStyle('#20271E')]}>{props.remaining.toLocaleString()}</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#73766D')]}>kcal left</Text>
    </HStack>
    <Text modifiers={[font({ weight: 'medium', size: 14 }), foregroundStyle('#264534')]}>{props.protein} / {props.proteinGoal}g protein</Text>
  </VStack>;
};

export default createWidget('DailyGlance', DailyGlance, { remaining: 2000, protein: 0, proteinGoal: 120 });
