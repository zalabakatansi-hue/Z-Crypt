import React, { useMemo } from 'react';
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

  const { linePoints, areaPoints, strokeColor, gradId, topOpacity } = useMemo(() => {
    const pointsArray =
      Array.isArray(data) && data.length >= 2 ? data : [1, 1.01, 0.99, 1.02];
    const min = Math.min(...pointsArray);
    const max = Math.max(...pointsArray);
    const range = max - min || 1;
    const padY = 4;
    const innerH = Math.max(1, height - padY * 2);

    const coords = pointsArray.map((val, idx) => {
      const x = (idx / (pointsArray.length - 1)) * width;
      const normalized = (val - min) / range;
      const y = padY + (1 - normalized) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const line = coords.join(' ');
    const area = `0,${height} ${line} ${width},${height}`;
    const color = isPositive ? theme.neonGreen : theme.danger;
    const id = `sparkGrad_${colorScheme}_${isPositive ? 'up' : 'down'}_${width}_${height}`;
    const opacity = colorScheme === 'dark' ? '0.28' : '0.18';

    return {
      linePoints: line,
      areaPoints: area,
      strokeColor: color,
      gradId: id,
      topOpacity: opacity,
    };
  }, [data, width, height, isPositive, theme.neonGreen, theme.danger, colorScheme]);

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        {showArea && (
          <>
            <Defs>
              <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={strokeColor} stopOpacity={topOpacity} />
                <Stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
              </LinearGradient>
            </Defs>
            <Polygon points={areaPoints} fill={`url(#${gradId})`} />
          </>
        )}
        <Polyline
          points={linePoints}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}
