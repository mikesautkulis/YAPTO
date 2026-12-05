import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, X, ArrowLeft, Check } from 'lucide-react';
import { AppSettings, ThemeDefinition } from '../types';
import { formatDateTokens, getSystemTimeFormatPattern } from '../utils/dateFormatter';

interface TimePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsert: (formattedTime: string) => void;
  settings: AppSettings;
  theme: ThemeDefinition;
}

export const TimePickerModal: React.FC<TimePickerModalProps> = ({
  isOpen,
  onClose,
  onInsert,
  settings,
  theme,
}) => {
  const clockRef = useRef<HTMLDivElement>(null);
  const timeFormatPattern = settings.dailyNotesTimeFormat || 'system';

  // Determine if user prefers 24-hour time format
  const is24Hour = useMemo(() => {
    const pattern = settings.dailyNotesTimeFormat || 'system';
    if (pattern === 'system' || pattern.toLowerCase() === 'system default') {
      return getSystemTimeFormatPattern().includes('HH');
    }
    return pattern.includes('HH');
  }, [settings.dailyNotesTimeFormat]);

  const [viewMode, setViewMode] = useState<'presets' | 'clock'>('presets');
  const [step, setStep] = useState<'hours' | 'minutes'>('hours');
  const [selectedHour, setSelectedHour] = useState<number>(() => new Date().getHours());
  const [selectedMinute, setSelectedMinute] = useState<number>(() => new Date().getMinutes());
  const [isPm, setIsPm] = useState<boolean>(() => new Date().getHours() >= 12);

  // Reset state when opening modal
  useEffect(() => {
    if (isOpen) {
      const now = new Date();
      setSelectedHour(now.getHours());
      setSelectedMinute(now.getMinutes());
      setIsPm(now.getHours() >= 12);
      setStep('hours');
      setViewMode('presets');
    }
  }, [isOpen]);

  // Handle keyboard shortcuts (Escape and Enter)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewMode === 'clock') {
          setViewMode('presets');
        } else {
          onClose();
        }
      } else if (e.key === 'Enter' && viewMode === 'clock') {
        e.preventDefault();
        handleConfirmCustom();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, viewMode, onClose, selectedHour, selectedMinute]);

  const times = useMemo(() => {
    const now = new Date();
    const in15m = new Date(now.getTime() + 15 * 60000);
    const in30m = new Date(now.getTime() + 30 * 60000);
    const in1h = new Date(now.getTime() + 60 * 60000);

    return {
      now,
      in15m,
      in30m,
      in1h,
      nowFormatted: formatDateTokens(now, timeFormatPattern),
    };
  }, [timeFormatPattern, isOpen]);

  const handleSelectPreset = (date: Date) => {
    const formatted = formatDateTokens(date, timeFormatPattern);
    onInsert(formatted);
    onClose();
  };

  const handleConfirmCustom = (hour = selectedHour, minute = selectedMinute) => {
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    const formatted = formatDateTokens(d, timeFormatPattern);
    onInsert(formatted);
    onClose();
  };

  // Convert 24-hour hour into 12-hour display value
  const displayHour12 = useMemo(() => {
    const h = selectedHour % 12;
    return h === 0 ? 12 : h;
  }, [selectedHour]);

  // Handle AM/PM toggle
  const toggleAmPm = (newIsPm: boolean) => {
    setIsPm(newIsPm);
    if (newIsPm && selectedHour < 12) {
      setSelectedHour(selectedHour + 12);
    } else if (!newIsPm && selectedHour >= 12) {
      setSelectedHour(selectedHour - 12);
    }
  };

  const isPointerDownRef = useRef(false);

  // Dial pointer interaction (supports both click and smooth drag)
  const calculateDialValue = (
    clientX: number,
    clientY: number,
    targetStep: 'hours' | 'minutes'
  ) => {
    if (!clockRef.current) return;
    const rect = clockRef.current.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Angle in degrees where 12 o'clock is 0 deg
    const angleRad = Math.atan2(dy, dx);
    const clockDeg = (angleRad * (180 / Math.PI) + 90 + 360) % 360;

    if (targetStep === 'hours') {
      if (is24Hour) {
        // 24-hour mode: Outer ring (1-12) vs Inner ring (00, 13-23)
        const hourVal = Math.round(clockDeg / 30) % 12;
        if (dist < 68) {
          // Inner ring (00, 13-23)
          const finalHour = hourVal === 0 ? 0 : hourVal + 12;
          setSelectedHour(finalHour);
        } else {
          // Outer ring (1-12)
          const finalHour = hourVal === 0 ? 12 : hourVal;
          setSelectedHour(finalHour);
        }
      } else {
        // 12-hour mode
        let hour12 = Math.round(clockDeg / 30) % 12;
        if (hour12 === 0) hour12 = 12;
        const finalHour = isPm ? (hour12 === 12 ? 12 : hour12 + 12) : hour12 === 12 ? 0 : hour12;
        setSelectedHour(finalHour);
      }
    } else {
      // Minutes step (0..59)
      const minuteVal = Math.round(clockDeg / 6) % 60;
      setSelectedMinute(minuteVal);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isPointerDownRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback
    }
    calculateDialValue(e.clientX, e.clientY, step);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    calculateDialValue(e.clientX, e.clientY, step);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    calculateDialValue(e.clientX, e.clientY, step);
    // When finishing selecting hour, advance to minutes
    if (step === 'hours') {
      setStep('minutes');
    }
    // When on minutes, remain on minutes for review before user clicks Set/Insert
  };

  // Preview string of current custom selection
  const previewCustomTime = useMemo(() => {
    const d = new Date();
    d.setHours(selectedHour, selectedMinute, 0, 0);
    return formatDateTokens(d, timeFormatPattern);
  }, [selectedHour, selectedMinute, timeFormatPattern]);

  if (!isOpen) return null;

  // Geometry calculations for clock hand
  const clockSize = 220;
  const center = clockSize / 2;

  let handAngleDeg = 0;
  let handRadius = 78;

  if (step === 'hours') {
    if (is24Hour) {
      if (selectedHour === 0) {
        handAngleDeg = 0;
        handRadius = 52;
      } else if (selectedHour >= 13) {
        handAngleDeg = (selectedHour - 12) * 30;
        handRadius = 52;
      } else {
        handAngleDeg = selectedHour * 30;
        handRadius = 80;
      }
    } else {
      handAngleDeg = displayHour12 * 30;
      handRadius = 78;
    }
  } else {
    handAngleDeg = selectedMinute * 6;
    handRadius = 78;
  }

  const handAngleRad = ((handAngleDeg - 90) * Math.PI) / 180;
  const handEndX = center + handRadius * Math.cos(handAngleRad);
  const handEndY = center + handRadius * Math.sin(handAngleRad);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-safe sm:px-4 pt-[calc(1rem+var(--safe-area-top,0px))] pb-[calc(1rem+var(--safe-area-bottom,0px)+var(--app-keyboard-offset-bottom,0px))] bg-black/65 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs max-h-[calc(100dvh-2rem-var(--safe-area-top,0px)-var(--safe-area-bottom,0px)-var(--app-keyboard-offset-bottom,0px))] overflow-y-auto rounded-[2px] p-5 border animate-in fade-in zoom-in-95 space-y-3"
        style={{
          backgroundColor: theme.bgSurface,
          borderColor: theme.border,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* VIEW 1: PRESETS VIEW (Matches Todo.txt dialog exactly) */}
        {viewMode === 'presets' ? (
          <>
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Clock size={16} className="text-amber-400" />
                <span>Insert Time</span>
              </h3>
              <button
                onClick={onClose}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5 text-xs font-semibold">
              <button
                onClick={() => handleSelectPreset(times.now)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-red-400 cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                Current Time ({times.nowFormatted})
              </button>

              <button
                onClick={() => handleSelectPreset(times.in15m)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-amber-400 cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                In 15 Minutes (+15m)
              </button>

              <button
                onClick={() => handleSelectPreset(times.in30m)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all text-yellow-400 cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer }}
              >
                In 30 Minutes (+30m)
              </button>

              <button
                onClick={() => handleSelectPreset(times.in1h)}
                className="w-full py-2 px-3 rounded-[2px] text-left hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textPrimary }}
              >
                In 1 Hour (+1h)
              </button>

              {/* Custom Time trigger - jumps straight to interactive clock face */}
              <div
                className="pt-2 border-t cursor-pointer"
                style={{ borderColor: theme.border }}
                onClick={() => setViewMode('clock')}
              >
                <label className="text-[11px] opacity-70 block mb-1 cursor-pointer select-none">
                  Custom Time:
                </label>
                <button
                  type="button"
                  onClick={() => setViewMode('clock')}
                  className="w-full px-2 py-1.5 rounded-[2px] text-xs outline-none flex items-center justify-between cursor-pointer hover:brightness-110 transition-all"
                  style={{
                    backgroundColor: theme.bgSurfaceContainer,
                    color: theme.textPrimary,
                  }}
                >
                  <span className="flex items-center gap-1.5 opacity-80">
                    <Clock size={13} className="text-amber-400" />
                    <span>Open Clock Face</span>
                  </span>
                  <span className="text-[10px] opacity-60">
                    {is24Hour ? '24h Dial →' : '12h Dial →'}
                  </span>
                </button>
              </div>
            </div>
          </>
        ) : (
          /* VIEW 2: INTERACTIVE ANALOG CLOCK FACE */
          <div className="space-y-3">
            {/* Header with back button, time display, and close button */}
            <div
              className="flex items-center justify-between pb-2 border-b"
              style={{ borderColor: theme.border }}
            >
              <button
                type="button"
                onClick={() => setViewMode('presets')}
                className="flex items-center gap-1 text-xs opacity-75 hover:opacity-100 cursor-pointer transition-opacity"
                title="Back to Presets"
              >
                <ArrowLeft size={15} />
                <span>Presets</span>
              </button>

              {/* Time display indicator & toggle */}
              <div className="flex items-center gap-1 font-mono text-sm font-bold">
                <button
                  type="button"
                  onClick={() => setStep('hours')}
                  className="px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: step === 'hours' ? theme.accent : theme.bgSurfaceContainer,
                    color: step === 'hours' ? '#ffffff' : theme.textPrimary,
                  }}
                  title="Select Hour"
                >
                  {is24Hour ? String(selectedHour).padStart(2, '0') : String(displayHour12)}
                </button>
                <span>:</span>
                <button
                  type="button"
                  onClick={() => setStep('minutes')}
                  className="px-2 py-0.5 rounded-[2px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: step === 'minutes' ? theme.accent : theme.bgSurfaceContainer,
                    color: step === 'minutes' ? '#ffffff' : theme.textPrimary,
                  }}
                  title="Select Minute"
                >
                  {String(selectedMinute).padStart(2, '0')}
                </button>

                {/* 12-Hour AM/PM Segmented Control */}
                {!is24Hour && (
                  <div
                    className="flex items-center ml-1 border rounded-[2px] overflow-hidden text-[10px]"
                    style={{ borderColor: theme.border }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleAmPm(false)}
                      className="px-1.5 py-0.5 font-bold cursor-pointer transition-colors"
                      style={{
                        backgroundColor: !isPm ? theme.accent : 'transparent',
                        color: !isPm ? '#ffffff' : theme.textPrimary,
                      }}
                    >
                      AM
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAmPm(true)}
                      className="px-1.5 py-0.5 font-bold cursor-pointer transition-colors"
                      style={{
                        backgroundColor: isPm ? theme.accent : 'transparent',
                        color: isPm ? '#ffffff' : theme.textPrimary,
                      }}
                    >
                      PM
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={onClose}
                className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {/* Sub-header instruction & formatted time preview */}
            <div className="flex items-center justify-between text-[11px] opacity-70 px-0.5">
              <span>
                {step === 'hours'
                  ? is24Hour
                    ? '1. Select hour (00-23)'
                    : '1. Select hour (1-12)'
                  : '2. Select minute (00-59)'}
              </span>
              <span className="font-mono text-[10px] font-semibold opacity-90">
                {previewCustomTime}
              </span>
            </div>

            {/* Analog Clock Dial */}
            <div
              ref={clockRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="relative mx-auto rounded-full border select-none cursor-pointer overflow-hidden transition-all touch-none"
              style={{
                width: `${clockSize}px`,
                height: `${clockSize}px`,
                backgroundColor: theme.bgSurfaceContainer,
                borderColor: theme.border,
              }}
            >
              {/* Center pivot dot */}
              <div
                className="absolute w-2.5 h-2.5 rounded-full -ml-[5px] -mt-[5px] z-20 pointer-events-none"
                style={{
                  left: `${center}px`,
                  top: `${center}px`,
                  backgroundColor: theme.accent,
                }}
              />

              {/* SVG Clock Hand & Indicator */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none z-10">
                <line
                  x1={center}
                  y1={center}
                  x2={handEndX}
                  y2={handEndY}
                  stroke={theme.accent}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle
                  cx={handEndX}
                  cy={handEndY}
                  r={
                    step === 'hours' && is24Hour && (selectedHour === 0 || selectedHour >= 13)
                      ? 13
                      : 14
                  }
                  fill={theme.accent}
                  opacity="0.9"
                />
              </svg>

              {/* Clock Numbers */}
              {step === 'hours' ? (
                is24Hour ? (
                  /* 24-HOUR CLOCK FACE: Outer ring (1-12) & Inner ring (00, 13-23) */
                  <>
                    {/* Outer Ring: 1 to 12 */}
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
                      const rad = ((h * 30 - 90) * Math.PI) / 180;
                      const x = center + 80 * Math.cos(rad);
                      const y = center + 80 * Math.sin(rad);
                      const isSelected = selectedHour === h;
                      return (
                        <div
                          key={`hour-outer-${h}`}
                          className="absolute flex items-center justify-center text-xs font-semibold rounded-full pointer-events-none z-15"
                          style={{
                            left: `${x}px`,
                            top: `${y}px`,
                            transform: 'translate(-50%, -50%)',
                            width: '24px',
                            height: '24px',
                            color: isSelected ? '#ffffff' : theme.textPrimary,
                          }}
                        >
                          {h}
                        </div>
                      );
                    })}

                    {/* Inner Ring: 13 to 23, and 00 */}
                    {[
                      { val: 0, label: '00', angle: 0 },
                      { val: 13, label: '13', angle: 30 },
                      { val: 14, label: '14', angle: 60 },
                      { val: 15, label: '15', angle: 90 },
                      { val: 16, label: '16', angle: 120 },
                      { val: 17, label: '17', angle: 150 },
                      { val: 18, label: '18', angle: 180 },
                      { val: 19, label: '19', angle: 210 },
                      { val: 20, label: '20', angle: 240 },
                      { val: 21, label: '21', angle: 270 },
                      { val: 22, label: '22', angle: 300 },
                      { val: 23, label: '23', angle: 330 },
                    ].map((item) => {
                      const rad = ((item.angle - 90) * Math.PI) / 180;
                      const x = center + 52 * Math.cos(rad);
                      const y = center + 52 * Math.sin(rad);
                      const isSelected = selectedHour === item.val;
                      return (
                        <div
                          key={`hour-inner-${item.val}`}
                          className="absolute flex items-center justify-center text-[10px] font-semibold rounded-full pointer-events-none z-15"
                          style={{
                            left: `${x}px`,
                            top: `${y}px`,
                            transform: 'translate(-50%, -50%)',
                            width: '22px',
                            height: '22px',
                            color: isSelected ? '#ffffff' : theme.textSecondary,
                            opacity: isSelected ? 1 : 0.8,
                          }}
                        >
                          {item.label}
                        </div>
                      );
                    })}
                  </>
                ) : (
                  /* 12-HOUR CLOCK FACE: Numbers 1 to 12 */
                  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
                    const rad = ((h * 30 - 90) * Math.PI) / 180;
                    const x = center + 78 * Math.cos(rad);
                    const y = center + 78 * Math.sin(rad);
                    const isSelected = displayHour12 === h;
                    return (
                      <div
                        key={`hour-12-${h}`}
                        className="absolute flex items-center justify-center text-xs font-semibold rounded-full pointer-events-none z-15"
                        style={{
                          left: `${x}px`,
                          top: `${y}px`,
                          transform: 'translate(-50%, -50%)',
                          width: '26px',
                          height: '26px',
                          color: isSelected ? '#ffffff' : theme.textPrimary,
                        }}
                      >
                        {h}
                      </div>
                    );
                  })
                )
              ) : (
                /* MINUTE CLOCK FACE: 00, 05, 10, ... 55 */
                [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => {
                  const rad = ((m * 6 - 90) * Math.PI) / 180;
                  const x = center + 78 * Math.cos(rad);
                  const y = center + 78 * Math.sin(rad);
                  const isSelected = selectedMinute === m;
                  return (
                    <div
                      key={`min-${m}`}
                      className="absolute flex items-center justify-center text-xs font-semibold rounded-full pointer-events-none z-15"
                      style={{
                        left: `${x}px`,
                        top: `${y}px`,
                        transform: 'translate(-50%, -50%)',
                        width: '26px',
                        height: '26px',
                        color: isSelected ? '#ffffff' : theme.textPrimary,
                      }}
                    >
                      {String(m).padStart(2, '0')}
                    </div>
                  );
                })
              )}
            </div>

            {/* Bottom confirmation action: Follows calendar picker pattern (Set time, then Set) */}
            <div
              className="pt-2 border-t flex items-center justify-between gap-2"
              style={{ borderColor: theme.border }}
            >
              <button
                type="button"
                onClick={() => setViewMode('presets')}
                className="py-1.5 px-3 rounded-[2px] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer"
                style={{ backgroundColor: theme.bgSurfaceContainer, color: theme.textSecondary }}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => handleConfirmCustom()}
                className="flex-1 py-1.5 px-3 rounded-[2px] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 transition-all"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentForeground,
                }}
              >
                <Check size={14} className="shrink-0" />
                <span>Set</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
