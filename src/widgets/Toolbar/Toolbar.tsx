import { Circle, Loader2, Moon, Pause, Scale, Sparkles, Square, Sun, Timer } from "lucide-react";
import type { CanvasTheme } from "../../entities/canvas";
import type { JudgeStatus } from "../../features/judge";
import type { QuestionGenStatus } from "../../features/questions";
import { Button } from "../../shared/components/ui/button";
import { formatDuration } from "../../shared/utils/utils";

type ToolbarProps = {
  isRecording: boolean;
  isPaused: boolean;
  durationMs: number;
  /** Interview time limit (with extensions), shown as "12:34 / 45:00". */
  limitMs?: number;
  extensions?: number;
  maxExtensions?: number;
  onExtend?: () => void;
  theme: CanvasTheme;
  hasRecording: boolean;
  onThemeChange: (theme: CanvasTheme) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onJudge: () => void;
  judgeStatus: JudgeStatus;
  enableJudge: boolean;
  onGenerateQuestion?: () => void;
  questionGenStatus?: QuestionGenStatus;
  enableQuestionGen?: boolean;
  /** Words for the start button, and with it for the judge button; icons alone when left out. */
  startLabel?: string;
};

export function Toolbar({
  isRecording,
  isPaused,
  durationMs,
  limitMs,
  extensions = 0,
  maxExtensions = 2,
  onExtend,
  theme,
  hasRecording,
  onThemeChange,
  onStart,
  onPause,
  onResume,
  onStop,
  onJudge,
  judgeStatus,
  enableJudge,
  onGenerateQuestion,
  questionGenStatus,
  enableQuestionGen,
  startLabel,
}: ToolbarProps) {
  return (
    <div className="toolbar" role="group" aria-label="Canvas controls">
      <div className="theme-toggle" role="group" aria-label="Theme">
        <Button
          type="button"
          className="theme-toggle-button"
          variant={theme === "light" ? "default" : "ghost"}
          size="icon"
          aria-pressed={theme === "light"}
          aria-label="Use light theme"
          title="Light theme"
          onClick={() => onThemeChange("light")}
        >
          <Sun aria-hidden="true" size={13} />
        </Button>
        <Button
          type="button"
          className="theme-toggle-button"
          variant={theme === "dark" ? "default" : "ghost"}
          size="icon"
          aria-pressed={theme === "dark"}
          aria-label="Use dark theme"
          title="Dark theme"
          onClick={() => onThemeChange("dark")}
        >
          <Moon aria-hidden="true" size={13} />
        </Button>
      </div>
      {enableQuestionGen && !isRecording && (
        <div className="question-gen-group" role="group" aria-label="Question generation">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            disabled={questionGenStatus?.state === "generating"}
            onClick={onGenerateQuestion}
            aria-label="Generate new question"
            title="New Question"
          >
            {questionGenStatus?.state === "generating" ? (
              <Loader2 aria-hidden="true" size={14} className="judge-button-running" />
            ) : (
              <Sparkles aria-hidden="true" size={14} />
            )}
          </Button>
        </div>
      )}
      <div
        className={`recording-control-strip ${isRecording ? "recording" : ""}`}
        role="group"
        aria-label="Recording controls"
      >
        <span
          className={`metric-pill ${limitMs && durationMs >= limitMs ? "metric-pill--over" : ""}`}
          title={limitMs ? "Interview time used / time allowed" : "Duration"}
        >
          <Timer aria-hidden="true" size={13} />
          <span>
            {formatDuration(durationMs)}
            {isRecording && limitMs ? ` / ${formatDuration(limitMs)}` : ""}
          </span>
          {isRecording && limitMs && extensions > 0 ? (
            <span className="metric-pill-note">Extended {extensions}/{maxExtensions}</span>
          ) : null}
        </span>
        {isRecording && limitMs && onExtend ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onExtend}
            disabled={extensions >= maxExtensions}
            title={
              extensions >= maxExtensions
                ? "No extensions left"
                : `Add 45 minutes (${maxExtensions - extensions} left)`
            }
          >
            +45 min
          </Button>
        ) : null}
        <div className="toolbar-actions">
          {isRecording ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={isPaused ? onResume : onPause}
                aria-label={isPaused ? "Resume recording" : "Pause recording"}
                title={isPaused ? "Resume recording" : "Pause recording"}
                className="recording-active-button"
              >
                {isPaused ? (
                  <Circle aria-hidden="true" size={12} fill="currentColor" />
                ) : (
                  <Pause aria-hidden="true" size={14} />
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onStop}
                aria-label="Stop recording"
                title="Stop recording"
                className="stop-button"
              >
                <Square aria-hidden="true" size={12} fill="currentColor" />
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size={startLabel ? "sm" : "icon"}
              onClick={onStart}
              aria-label={startLabel ?? "Start recording"}
              title={startLabel ? "Starts the clock and the recording" : "Start recording"}
              className="record-button"
            >
              <Circle aria-hidden="true" size={12} fill="currentColor" />
              {startLabel}
            </Button>
          )}
          {!isRecording && hasRecording && enableJudge && (
            <Button
              type="button"
              variant="secondary"
              size={startLabel ? "sm" : "icon"}
              disabled={judgeStatus.state === "running"}
              onClick={onJudge}
              className={judgeStatus.state === "running" ? "judge-button-running" : ""}
              aria-label="Run judge evaluation"
              title={judgeStatus.state === "running" ? judgeStatus.step ?? "Judging" : "Judge"}
            >
              {judgeStatus.state === "running" ? (
                <Loader2 aria-hidden="true" size={14} />
              ) : (
                <Scale aria-hidden="true" size={14} />
              )}
              {startLabel ? (judgeStatus.state === "running" ? judgeStatus.step ?? "Judging" : "Get feedback") : null}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
