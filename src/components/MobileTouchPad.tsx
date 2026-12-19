import React, { useRef } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Flame } from 'lucide-react';
import { MobileControlInput, VehicleMode } from '../types/portfolio';

interface MobileTouchPadProps {
  visible: boolean;
  vehicleMode: VehicleMode;
  onChange: (input: MobileControlInput) => void;
}

export const MobileTouchPad: React.FC<MobileTouchPadProps> = ({
  visible,
  vehicleMode,
  onChange,
}) => {
  const stateRef = useRef<MobileControlInput>({
    throttle: 0,
    steer: 0,
    vertical: 0,
    boost: false,
    handbrake: false,
  });

  if (!visible) return null;

  const update = (patch: Partial<MobileControlInput>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    onChange(stateRef.current);
  };

  return (
    <div className="fixed inset-x-4 bottom-24 z-20 flex items-end justify-between pointer-events-none select-none">
      {/* Left: Steering / Yaw */}
      <div className="flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          onPointerDown={() => update({ steer: 1 })}
          onPointerUp={() => update({ steer: 0 })}
          onPointerLeave={() => update({ steer: 0 })}
          onPointerCancel={() => update({ steer: 0 })}
          aria-label="Turn left"
          className="w-14 h-14 rounded-xl bg-[#181615]/92 border border-white/15 flex items-center justify-center text-[#f5f1eb] active:bg-[#d97706] active:text-white transition-colors"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <button
          type="button"
          onPointerDown={() => update({ steer: -1 })}
          onPointerUp={() => update({ steer: 0 })}
          onPointerLeave={() => update({ steer: 0 })}
          onPointerCancel={() => update({ steer: 0 })}
          aria-label="Turn right"
          className="w-14 h-14 rounded-xl bg-[#181615]/92 border border-white/15 flex items-center justify-center text-[#f5f1eb] active:bg-[#d97706] active:text-white transition-colors"
        >
          <ArrowRight className="w-6 h-6" />
        </button>
      </div>

      {/* Right: Drive Pedals or Flight Controls */}
      <div className="flex items-end gap-2 pointer-events-auto">
        {vehicleMode === 'ironman' && (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onPointerDown={() => update({ vertical: 1 })}
              onPointerUp={() => update({ vertical: 0 })}
              onPointerLeave={() => update({ vertical: 0 })}
              onPointerCancel={() => update({ vertical: 0 })}
              aria-label="Ascend"
              className="w-14 h-12 rounded-xl bg-[#181615]/92 border border-[#10b981]/50 flex items-center justify-center text-[#34d399] active:bg-[#10b981] active:text-[#181615] transition-colors"
            >
              <ChevronUp className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={() => update({ vertical: -1 })}
              onPointerUp={() => update({ vertical: 0 })}
              onPointerLeave={() => update({ vertical: 0 })}
              onPointerCancel={() => update({ vertical: 0 })}
              aria-label="Descend"
              className="w-14 h-12 rounded-xl bg-[#181615]/92 border border-white/15 flex items-center justify-center text-[#f5f1eb] active:bg-[#d97706] active:text-white transition-colors"
            >
              <ChevronDown className="w-6 h-6" />
            </button>
          </div>
        )}

        <button
          type="button"
          onPointerDown={() => update({ throttle: -1 })}
          onPointerUp={() => update({ throttle: 0 })}
          onPointerLeave={() => update({ throttle: 0 })}
          onPointerCancel={() => update({ throttle: 0 })}
          aria-label={vehicleMode !== 'car' ? 'Pitch back' : 'Reverse or brake'}
          className="w-14 h-14 rounded-xl bg-[#181615]/92 border border-white/15 flex items-center justify-center text-[#f5f1eb] active:bg-[#ef4444] active:text-white transition-colors"
        >
          <ArrowDown className="w-6 h-6" />
        </button>

        {vehicleMode === 'car' && (
          <button
            type="button"
            onPointerDown={() => update({ throttle: 1, boost: true })}
            onPointerUp={() => update({ throttle: 0, boost: false })}
            onPointerLeave={() => update({ throttle: 0, boost: false })}
            onPointerCancel={() => update({ throttle: 0, boost: false })}
            aria-label="Turbo boost"
            className="w-14 h-14 rounded-xl bg-[#181615]/92 border border-[#38bdf8]/40 flex items-center justify-center text-[#38bdf8] active:bg-[#38bdf8] active:text-[#181615] transition-colors"
          >
            <Flame className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onPointerDown={() => update({ throttle: 1 })}
          onPointerUp={() => update({ throttle: 0 })}
          onPointerLeave={() => update({ throttle: 0 })}
          onPointerCancel={() => update({ throttle: 0 })}
          aria-label={vehicleMode !== 'car' ? 'Fly forward' : 'Accelerate'}
          className="w-14 h-16 rounded-xl bg-[#d97706] border border-[#fdba74]/40 flex items-center justify-center text-white active:bg-[#b45309] transition-colors"
        >
          <ArrowUp className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
};
