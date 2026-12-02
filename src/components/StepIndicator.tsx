import { Check } from 'lucide-react';
import { WIZARD_STEPS } from '../data/catalogs';
import type { StepId } from '../types/lesson';

interface StepIndicatorProps {
  currentStep: StepId;
  maxReachedStep: StepId;
  onSelectStep: (step: StepId) => void;
}

export function StepIndicator({
  currentStep,
  maxReachedStep,
  onSelectStep,
}: StepIndicatorProps) {
  return (
    <nav
      aria-label="Этапы создания технологической карты"
      className="no-print w-full bg-white border-b border-slate-200/80 px-3 sm:px-8 py-3.5 sm:py-4"
    >
      <div className="max-w-5xl mx-auto flex items-start justify-between gap-1 sm:gap-2">
        {WIZARD_STEPS.map((step, index) => {
          const isActive = step.id === currentStep;
          const isCompleted = step.id < currentStep;
          const isClickable = step.id <= maxReachedStep || step.id <= currentStep;

          return (
            <div key={step.id} className="flex items-start flex-1 last:flex-none min-w-0">
              <button
                type="button"
                onClick={() => isClickable && onSelectStep(step.id)}
                disabled={!isClickable}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Шаг ${step.id}: ${step.shortTitle}`}
                className={`group flex flex-col items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg px-0.5 sm:px-1 py-0.5 transition-colors shrink-0 ${
                  isClickable ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                }`}
              >
                <span
                  className={`w-7 h-7 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs sm:text-sm font-semibold tabular-nums transition-all duration-150 ${
                    isActive
                      ? 'bg-amber-50 border-2 border-amber-400 text-amber-700 shadow-[0_0_0_3px_rgba(251,191,36,0.16)]'
                      : isCompleted
                      ? 'bg-amber-50 border-2 border-amber-400 text-amber-600 group-hover:bg-amber-100'
                      : 'bg-white border border-slate-300 text-slate-500 group-hover:border-slate-400'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" /> : step.id}
                </span>
                <span
                  className={`hidden sm:block text-xs font-medium text-center leading-tight max-w-[96px] ${
                    isActive || isCompleted ? 'text-amber-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {step.shortTitle}
                </span>
                {isActive && (
                  <span className="sm:hidden text-[10px] font-semibold text-amber-700 text-center leading-tight max-w-[68px] truncate">
                    {step.shortTitle}
                  </span>
                )}
              </button>

              {index < WIZARD_STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={`h-[2px] flex-1 mx-1 sm:mx-3 mt-[15px] sm:mt-[19px] rounded-full transition-colors duration-200 ${
                    step.id < currentStep ? 'bg-amber-400' : 'bg-slate-200'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
