import { Mic, MicOff } from 'lucide-react';
import { useSpeechToText } from './useSpeechToText';

export default function VoiceNoteButton({ onTranscript, className = '' }) {
  const { supported, listening, error, start, stop } = useSpeechToText({ onTranscript });

  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={() => (listening ? stop() : start())}
      title={error || (listening ? 'Stop voice dictation' : 'Dictate note with microphone')}
      aria-label={listening ? 'Stop voice note' : 'Dictate voice note'}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
        listening
          ? 'border-[#F45866]/60 bg-[#F45866]/15 text-[#F45866] animate-pulse'
          : 'border-white/15 bg-white/[0.04] text-[#C7CEDB] hover:border-[#E4B45A]/45 hover:text-[#E4B45A]'
      } ${className}`}
    >
      {listening ? <MicOff size={12} /> : <Mic size={12} />}
      <span>{listening ? 'Listening...' : 'Voice Note'}</span>
    </button>
  );
}
