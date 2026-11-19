import { Column, Row, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

import type { QuickCaptureProps } from './quick-capture';

const QuickCapture = (props: QuickCaptureProps) => {
  'widget';
  return <Column modifiers={[fillMaxSize(), background('#FFFEFA'), cornerRadius(18), paddingAll(14)]}>
    <Text color="#264534" style={{ fontWeight: "700", fontSize: 12 }}>{props.title}</Text>
    <Text color="#20271E" style={{ fontWeight: "600", fontSize: 17 }}>What did you eat?</Text>
    <Row><Text color="#73766D" style={{ fontSize: 12 }}>◉ Photo   ● Voice   Aa Text</Text></Row>
  </Column>;
};

export default createWidget('QuickCapture', QuickCapture, { title: 'A little food note' });
