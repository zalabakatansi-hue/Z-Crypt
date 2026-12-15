import React, { useId, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Polyline, Defs, LinearGradient, Stop, Polygon } from 'react-native-svg';
import { useAppTheme } from '../app/_layout';

interface SparklineChartProps {
  data: number[];
  width?: number;
  height?: number;
  isPositive?: boolean;
  showArea?: boolean;
}

export function SparklineChart({
  data,
  width = 86,
  height = 34,
  isPositive = true,
  showArea = true,
}: SparklineChartProps) {
  const { theme, colorScheme } = useAppTheme();
  const rawId = useId();
  const gradId = `spark_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const chart = useMemo(() => {
    const validPoints = Array.isArray(data)
      ? data.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
      : [];
    if (validPoints.length < 2) return null;

    const min = Math.min(...validPoints);
    const max = Math.max(...validPoints);
    const rawRange = max - min;
    const range =
      rawRange > 0 ? rawRange : Math.max(Math.abs(max) * 0.001, 1e-8);
    const padY = 4;
    const innerH = Math.max(1, height - padY * 2);

    const coords = validPoints.map((val, idx) => {
      const x = (idx / (validPoints.length - 1)) * width;
      const normalized =
        rawRange > 0 ? (val - min) / range : 0.5;
      const y = padY + (1 - normalized) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const linePoints = coords.join(' ');
    const areaPoints = `0,${height} ${linePoints} ${width},${height}`;
    const strokeColor = isPositive ? theme.neonGreen : theme.danger;
    const topOpacity = colorScheme === 'dark' ? '0.28' : '0.18';

    return {
      linePoints,
      areaPoints,
      strokeColor,
      topOpacity,
    };
  }, [data, width, height, isPositive, theme.neonGreen, theme.danger, colorScheme]);

  if (!chart) return null;

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        {showArea && (
          <>
            <Defs>
              <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={chart.strokeColor} stopOpacity={chart.topOpacity} />
                <Stop offset="100%" stopColor={chart.strokeColor} stopOpacity="0.0" />
              </LinearGradient>
            </Defs>
            <Polygon points={chart.areaPoints} fill={`url(#${gradId})`} />
          </>
        )}
        <Polyline
          points={chart.linePoints}
          fill="none"
          stroke={chart.strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
