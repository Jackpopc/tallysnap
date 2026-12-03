import { Check } from 'lucide-react';
import { TEXT, type Lang } from '../i18n';

interface StepIndicatorProps {
  lang: Lang;
  currentStep: number;
  onSelectStep: (step: number) => void;
}

export function StepIndicator({ lang, currentStep, onSelectStep }: StepIndicatorProps) {
  const labels = TEXT[lang].steps;

  return (
    <nav className="stepper" aria-label="Reconciliation steps">
      {labels.map((label, idx) => {
        const id = idx + 1;
        const isDone = id < currentStep;
        const isActive = id === currentStep;
        return (
          <button
            key={id}
            type="button"
            className={`step-pill ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
            onClick={() => isDone && onSelectStep(id)}
            disabled={!isDone && !isActive}
          >
            <span className="step-num">{isDone ? <Check size={11} /> : id}</span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
