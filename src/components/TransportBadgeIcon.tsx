import React from 'react';
import {
  Bike,
  Bus,
  Car,
  Footprints,
  Plane,
  Ship,
  TrainFront,
  TramFront,
} from 'lucide-react';
import { TransportMode } from '../types/timeline';
import { TRANSPORT_META } from '../utils/transport';

interface Props {
  mode: TransportMode;
  size?: number;
  showLabel?: boolean;
  active?: boolean;
}

export const TransportBadgeIcon: React.FC<Props> = ({
  mode,
  size = 28,
  showLabel = false,
  active = false,
}) => {
  const meta = TRANSPORT_META[mode];
  const iconSize = Math.round(size * 0.52);

  const renderIcon = () => {
    const props = { size: iconSize, strokeWidth: 2.2 };
    switch (mode) {
      case 'flight':
        return <Plane {...props} />;
      case 'train':
        return <TrainFront {...props} />;
      case 'subway':
        return <TramFront {...props} />;
      case 'car':
        return <Car {...props} />;
      case 'bus':
        return <Bus {...props} />;
      case 'ferry':
        return <Ship {...props} />;
      case 'bike':
        return <Bike {...props} />;
      case 'walk':
        return <Footprints {...props} />;
    }
  };

  return (
    <span className="transport-badge-wrap">
      <span
        className="transport-circle-icon"
        style={{
          width: size,
          height: size,
          backgroundColor: active ? meta.color : meta.bgDark,
          borderColor: meta.color,
          color: active ? '#06111f' : meta.color,
        }}
        title={meta.label}
      >
        {renderIcon()}
      </span>
      {showLabel && <span className="transport-badge-label">{meta.shortLabel}</span>}
    </span>
  );
};
