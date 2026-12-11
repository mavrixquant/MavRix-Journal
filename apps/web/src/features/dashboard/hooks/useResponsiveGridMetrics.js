import { useEffect, useState } from 'react';
import { useDensity } from '@/shared/appearance/appearance';
import { getResponsiveGridMetrics } from '../layout/dashboardLayout';

export function useResponsiveGridMetrics() {
  const density = useDensity();
  const [metrics, setMetrics] = useState(() =>
    typeof window === 'undefined'
      ? getResponsiveGridMetrics(1280, density)
      : getResponsiveGridMetrics(window.innerWidth, density)
  );

  useEffect(() => {
    const update = () =>
      setMetrics(
        getResponsiveGridMetrics(
          typeof window === 'undefined' ? 1280 : window.innerWidth,
          density
        )
      );

    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [density]);

  return metrics;
}