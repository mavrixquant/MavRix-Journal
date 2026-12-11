
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  RadarController,
  RadialLinearScale,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { isReducedMotion } from '@/shared/appearance/appearance';

const mavrixMotionPlugin = {
  id: 'mavrixMotion',
  beforeInit(chart) {
    chart.$mavrixBaseAnimation = chart.options.animation;
    if (isReducedMotion()) {
      chart.options.animation = false;
    }
  },
  beforeUpdate(chart) {
    if (chart.$mavrixBaseAnimation === undefined) {
      chart.$mavrixBaseAnimation = chart.options.animation;
    }
    if (isReducedMotion()) {
      chart.options.animation = false;
    } else if (chart.options.animation === false && chart.$mavrixBaseAnimation !== undefined) {
      chart.options.animation = chart.$mavrixBaseAnimation;
    }
  },
};

Chart.register(
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  RadarController,
  RadialLinearScale,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
  mavrixMotionPlugin
);