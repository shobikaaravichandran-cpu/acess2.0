import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  Loader2,
  MapPin,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  OBSTACLE_LABELS,
  OBSTACLE_ORDER,
  ObstacleReport,
  ObstacleType,
  PhotoAnalysisResult,
  ReportSource,
  ReportStatus,
  RouteSegment,
} from '../types/accessmap';
import { compressImageFile, formatExactTimestamp } from '../lib/format';
import { SafeImage } from './SafeImage';

interface ReportModalProps {
  segments: RouteSegment[];
  initialSegmentId: string | null;
  onClose: () => void;
  onSubmit: (report: ObstacleReport) => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  segments,
  initialSegmentId,
  onClose,
  onSubmit,
}) => {
  const defaultSeg =
    segments.find((s) => s.id === initialSegmentId) ?? segments[0];

  const [segmentId, setSegmentId] = useState(defaultSeg.id);
  const [selectedType, setSelectedType] = useState<ObstacleType>(
    ObstacleType.BlockedRamp,
  );
  const [note, setNote] = useState('');
  const [capturedAt] = useState(() => new Date().toISOString());
  const [coords, setCoords] = useState(defaultSeg.center);
  const [gpsStatus, setGpsStatus] = useState<string>('Segment midpoint captured');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<PhotoAnalysisResult | null>(
    null,
  );
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [userOverrodeType, setUserOverrodeType] = useState(false);
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high'>('high');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedSegment =
    segments.find((s) => s.id === segmentId) ?? segments[0];

  const handleSegmentChange = (nextId: string) => {
    setSegmentId(nextId);
    const seg = segments.find((s) => s.id === nextId);
    if (seg) {
      setCoords(seg.center);
      setGpsStatus('Segment midpoint captured');
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unavailable on this device');
      return;
    }
    setGpsStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setGpsStatus('Live GPS coordinates captured');
      },
      () => {
        setGpsStatus('Location denied — keeping segment coordinates');
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handlePhotoSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setAnalysisError(null);
    setAnalysisResult(null);
    setUserOverrodeType(false);

    try {
      const { dataUrl, mimeType } = await compressImageFile(file);
      setPhotoUrl(dataUrl);
      setIsAnalyzing(true);

      const response = await fetch('/api/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
        }),
      });

      const payload = (await response.json()) as Partial<PhotoAnalysisResult> & {
        error?: string;
      };

      if (!response.ok) {
        setAnalysisError(
          payload.error ||
            'Could not analyze this photo. Please select an obstacle type manually.',
        );
        return;
      }

      if (payload.obstacleType && payload.description) {
        const result: PhotoAnalysisResult = {
          obstacleType: payload.obstacleType,
          description: payload.description,
          severity: payload.severity ?? 'medium',
          confidence: payload.confidence ?? 78,
        };
        setAnalysisResult(result);
        setSelectedType(result.obstacleType);
        setNote(result.description);
        setSeverity(result.severity);
      }
    } catch {
      setAnalysisError(
        'Network error while analyzing photo. Please pick an obstacle type manually.',
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClearPhoto = () => {
    setPhotoUrl(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    setUserOverrodeType(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newReport: ObstacleReport = {
      id: `rep-user-${Date.now()}`,
      segmentId,
      type: selectedType,
      note:
        note.trim() ||
        `${OBSTACLE_LABELS[selectedType]} reported at ${selectedSegment.landmarkHint}.`,
      createdAt: new Date().toISOString(),
      coords,
      source: ReportSource.Community,
      status: ReportStatus.Active,
      photoUrl: photoUrl ?? undefined,
      photoCaption: note.trim() || undefined,
      reporterLabel: 'Community reporter',
      severity,
    };
    onSubmit(newReport);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-in w-full max-w-lg max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2
              id="report-modal-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Report an obstacle
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Updates route confidence and ranking immediately
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report form"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Segment Selector */}
          <div>
            <label
              htmlFor="report-segment"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Route segment
            </label>
            <select
              id="report-segment"
              value={segmentId}
              onChange={(e) => handleSegmentChange(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F5C5E]"
            >
              {segments.map((s) => (
                <option key={s.id} value={s.id}>
                  Route {s.routeShort} · {s.name}
                </option>
              ))}
            </select>

            {/* Auto-captured time and location */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                {formatExactTimestamp(capturedAt)}
              </span>
              <span className="inline-flex items-center gap-1 font-mono">
                <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">{gpsStatus}</span>
              <button
                type="button"
                onClick={handleCaptureGps}
                className="text-[11px] font-semibold text-[#0F5C5E] hover:underline min-h-[32px]"
              >
                Use live GPS
              </button>
            </div>
          </div>

          {/* Photo Upload + Gemini Photo Analysis */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700">
                Photo evidence (optional)
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#0F5C5E] font-medium">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Auto-suggests obstacle type
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="sr-only"
              id="obstacle-photo-input"
            />

            {!photoUrl ? (
              <div className="flex gap-2">
                <label
                  htmlFor="obstacle-photo-input"
                  className="flex-1 min-h-[76px] rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 hover:border-[#0F5C5E] transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer px-4 py-3 text-center"
                >
                  <div className="flex items-center gap-2 text-slate-700">
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <span className="text-xs font-semibold text-slate-800">
                    Take or upload a photo
                  </span>
                  <span className="text-[11px] text-slate-500">
                    We will suggest the obstacle category and summary for you to review
                  </span>
                </label>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                <div className="relative">
                  <SafeImage
                    src={photoUrl}
                    alt="Uploaded obstacle preview"
                    className="w-full max-h-48 object-cover"
                  />
                  <button
                    type="button"
                    onClick={handleClearPhoto}
                    aria-label="Remove photo"
                    className="absolute top-2 right-2 min-h-[36px] min-w-[36px] rounded-lg bg-slate-900/75 text-white flex items-center justify-center hover:bg-slate-900"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-3 text-xs border-t border-slate-200">
                  {isAnalyzing && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <Loader2 className="w-4 h-4 animate-spin text-[#0F5C5E]" aria-hidden="true" />
                      <span>Analyzing photo to suggest obstacle type...</span>
                    </div>
                  )}

                  {!isAnalyzing && analysisResult && (
                    <div className="flex items-start gap-2 text-emerald-900">
                      <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold">
                          Suggested: {OBSTACLE_LABELS[analysisResult.obstacleType]}
                          {userOverrodeType ? ' (overridden)' : ''}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          Pre-filled below. You can change the category or description before submitting.
                        </p>
                      </div>
                    </div>
                  )}

                  {!isAnalyzing && analysisError && (
                    <div className="flex items-start gap-2 text-amber-900">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <p>{analysisError}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 7 Obstacle Types (Large Tap Targets) */}
          <fieldset>
            <legend className="text-xs font-semibold text-slate-700 mb-2">
              Obstacle type
            </legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {OBSTACLE_ORDER.map((type) => {
                const active = selectedType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedType(type);
                      if (analysisResult && type !== analysisResult.obstacleType) {
                        setUserOverrodeType(true);
                      }
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-all ${
                      active
                        ? 'border-[#0F5C5E] bg-[#0F5C5E] text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    {OBSTACLE_LABELS[type]}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="report-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Short description (optional)
            </label>
            <textarea
              id="report-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Scooter parked across curb ramp near bus shelter."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F5C5E]"
            />
          </div>
        </div>

        {/* Sticky Actions */}
        <div className="p-4 border-t border-slate-200 bg-white flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isAnalyzing}
            className="flex-1 min-h-[48px] rounded-xl bg-[#0F5C5E] hover:bg-[#0B4749] disabled:opacity-60 text-white text-sm font-semibold transition-all"
          >
            Submit report
          </button>
        </div>
      </form>
    </div>
  );
};
