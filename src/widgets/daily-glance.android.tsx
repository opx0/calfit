import { Column, Row, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { DailyGlanceProps } from './daily-glance';

const DailyGlance = (props: DailyGlanceProps) => {
  'widget';
  return <Column modifiers={[fillMaxSize(), background('#FFFEFA'), cornerRadius(18), paddingAll(16)]}>
    <Text color="#264534" style={{ fontWeight: "700", fontSize: 12 }}>TODAY · CALFIT</Text>
    <Row>
      <Text color="#20271E" style={{ fontWeight: "700", fontSize: 30 }}>{props.remaining.toLocaleString()}</Text>
      <Text color="#73766D" style={{ fontSize: 12 }}>kcal left</Text>
    </Row>
    <Text color="#264534" style={{ fontWeight: "600", fontSize: 14 }}>{props.protein} / {props.proteinGoal}g protein</Text>
  </Column>;
};

export default createWidget('DailyGlance', DailyGlance, { remaining: 2000, protein: 0, proteinGoal: 120 });
