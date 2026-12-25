import { useEffect, useState } from "react";
import { ChevronLeft, Cpu, HardDrive, Mic, Target } from "lucide-react";
import { useSettings } from "../../app/providers/SettingsProvider";
import { normalizeTargetLevel, targetLevelLabels, type Settings, type TargetLevel } from "../../entities/settings/model/types";
import { PhoneReviewDialog } from "../../features/phone";
import { validateSettings } from "../../features/settings";
import { Button } from "../../shared/components/ui/button";
import { LOCAL_AI, fetchLocalAiInfo, type LocalAiInfo } from "../../shared/lib/ai/localMode";
import { isSpeechSupported, speakText, stopSpeaking, useKokoroVoices, useSpeechVoices } from "../../shared/lib/audio/speech";
import { useBackClosesDialog } from "../../shared/lib/backButton";
import { restoreFromBackup, restoredText } from "../../shared/lib/storage/restoreBackup";
import { Choice, Group, NumberField, PlainRow, Switch, Text } from "./fields";

const SECTIONS = [
  { id: "interview", label: "Interview", icon: Target },
  { id: "voice", label: "Voice", icon: Mic },
  { id: "ai", label: "AI", icon: Cpu },
  ...(LOCAL_AI ? [{ id: "saved", label: "Saved interviews", icon: HardDrive } as const] : []),
] as const;

type SectionId = (typeof SECTIONS)[number]["id"];

const KOKORO_ACCENTS: Record<string, string> = { a: "American", b: "British", h: "Indian" };

function kokoroVoiceLabel(id: string): string {
  const [prefix, name = id] = id.split("_");
  const accent = KOKORO_ACCENTS[prefix[0]] ?? prefix[0];
  const gender = prefix[1] === "m" ? "male" : "female";
  const pretty = name.charAt(0).toUpperCase() + name.slice(1);
  return `${pretty} (${accent} ${gender})${id === "bm_george" ? ", default" : ""}`;
}

/** Whole numbers from 0 to `max`, or `usual` if it isn't a number. */
const wholeUpTo = (max: number, usual: number) => (typed: number) =>
  Number.isFinite(typed) ? Math.round(Math.min(max, Math.max(0, typed))) : usual;

type SectionProps = {
  settings: Settings;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** What the interviewer is called. */
  name: string;
};

function InterviewSection({ settings, set, name }: SectionProps) {
  return (
    <>
      <Group>
        <Choice
          label="Suggested level"
          hint="You pick the level again before each interview."
          value={normalizeTargetLevel(settings.targetLevel)}
          options={Object.entries(targetLevelLabels)}
          onChange={(level) => set("targetLevel", level as TargetLevel)}
        />
        <NumberField
          label="Interview length"
          hint="You can add 45 minutes up to twice."
          unit="min"
          min={10}
          max={120}
          step={5}
          value={settings.interviewMinutes}
          read={(typed) => (Number.isFinite(typed) && Math.round(typed) > 0 ? Math.round(typed) : 45)}
          onChange={(minutes) => set("interviewMinutes", minutes)}
        />
      </Group>
      <Group title="During the interview">
        <Switch label="Curveball halfway through" on={settings.enableCurveballs} onChange={(on) => set("enableCurveballs", on)} />
        <Switch
          label="Nudges"
          hint={`${name} speaks up when your diagram or code goes off track.`}
          on={settings.enableCanvasNudges}
          onChange={(on) => set("enableCanvasNudges", on)}
        />
        <Switch label="Run my code" hint="In coding and low-level design." on={settings.enableCodeRunning} onChange={(on) => set("enableCodeRunning", on)} />
        <Switch label="AI partner" hint="In low-level design." on={settings.enableAiPartner} onChange={(on) => set("enableAiPartner", on)} />
      </Group>
      <Group title="Names">
        <Text label="Interviewer" value={settings.interviewerName} maxLength={30} placeholder="Hobbs" onChange={(v) => set("interviewerName", v)} />
        <Text label="App" value={settings.appName} maxLength={40} placeholder="Solve Out Loud" onChange={(v) => set("appName", v)} />
      </Group>
    </>
  );
}

function VoiceSection({ settings, set, name }: SectionProps) {
  const voices = useSpeechVoices();
  const kokoroVoices = useKokoroVoices();
  const kokoro = LOCAL_AI && settings.ttsEngine === "kokoro";
  return (
    <>
      <Group>
        <Switch label="Record audio" on={settings.enableAudioRecording} onChange={(on) => set("enableAudioRecording", on)} />
        <Switch label="Write down what you say" on={settings.enableAudioTranscription} onChange={(on) => set("enableAudioTranscription", on)} />
        {isSpeechSupported() ? (
          <Switch label={`${name} speaks`} hint="When off, replies are text only." on={settings.speakReplies} onChange={(on) => set("speakReplies", on)} />
        ) : null}
      </Group>
      {isSpeechSupported() && settings.speakReplies ? (
        <Group title={`${name}'s voice`}>
          {LOCAL_AI ? (
            <Choice
              label="Engine"
              hint={kokoro && !kokoroVoices.length ? "Kokoro isn't running yet, so the browser's voice is used until it is." : undefined}
              value={settings.ttsEngine}
              options={[
                ["kokoro", "Kokoro (natural)"],
                ["browser", "Your browser's voice"],
              ]}
              onChange={(engine) => set("ttsEngine", engine as Settings["ttsEngine"])}
            />
          ) : null}
          {kokoro ? (
            <Choice
              label="Voice"
              value={settings.kokoroVoice}
              options={(kokoroVoices.length ? kokoroVoices : [settings.kokoroVoice || "bm_george"])
                .filter((v) => /^[abh][fm]_/.test(v))
                .map((v) => [v, kokoroVoiceLabel(v)])}
              onChange={(voice) => set("kokoroVoice", voice)}
            />
          ) : (
            <Choice
              label="Voice"
              value={settings.replyVoice}
              options={[["", "Browser default"], ...voices.map((v): [string, string] => [v.name, `${v.name} (${v.lang})`])]}
              onChange={(voice) => set("replyVoice", voice)}
            />
          )}
          <PlainRow label="Hear it">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                speakText(`Hi, I'm ${name}, and I'll be your interviewer today. Walk me through your design.`, kokoro ? undefined : settings.replyVoice)
              }
            >
              Play
            </Button>
            <Button variant="outline" size="sm" onClick={() => stopSpeaking()}>
              Stop
            </Button>
          </PlainRow>
        </Group>
      ) : null}
      <Group title="Hands-free">
        <Switch
          label={`Interrupt ${name} by talking`}
          on={settings.conversationBargeIn}
          onChange={(on) => set("conversationBargeIn", on)}
        />
        <NumberField
          label={`Pause before ${name} answers`}
          hint={`Ending on "um" or "and" gets you a few seconds more.`}
          unit="sec"
          min={0.5}
          max={5}
          step={0.1}
          value={settings.conversationSilenceMs / 1000}
          read={(typed) => (Number.isFinite(typed) && typed > 0 ? Math.round(Math.min(5, Math.max(0.5, typed)) * 1000) / 1000 : 2)}
          onChange={(seconds) => set("conversationSilenceMs", Math.round(seconds * 1000))}
        />
        <NumberField
          label="Ask again if you stay quiet"
          hint="0 turns it off."
          unit="sec"
          min={0}
          max={120}
          step={5}
          value={settings.conversationReaskSeconds ?? 20}
          read={wholeUpTo(120, 20)}
          onChange={(seconds) => set("conversationReaskSeconds", seconds)}
        />
        <NumberField
          label={`Time to think after "let me think"`}
          hint={`Then ${name} checks in once. 0 means never.`}
          unit="sec"
          min={0}
          max={600}
          step={15}
          value={settings.conversationThinkingSeconds ?? 120}
          read={wholeUpTo(600, 120)}
          onChange={(seconds) => set("conversationThinkingSeconds", seconds)}
        />
      </Group>
    </>
  );
}

function AiSection({ settings, set, name }: SectionProps) {
  // Local mode: which AI tool the server runs, and its default models.
  const [aiInfo, setAiInfo] = useState<LocalAiInfo | null>(null);
  useEffect(() => {
    if (LOCAL_AI) void fetchLocalAiInfo().then(setAiInfo);
  }, []);
  const errors = validateSettings(settings);
  const errorOf = (field: keyof Settings) => errors.find((e) => e.field === field)?.message;
  return (
    <>
      {LOCAL_AI ? (
        <Group>
          <PlainRow
            label="AI tool"
            hint={
              <>
                Runs on this computer, no API keys needed. To switch, stop the app and run <code>npm run setup:codex</code> or{" "}
                <code>npm run setup:claude</code>.
              </>
            }
          >
            {aiInfo?.label ?? "Claude Code"}
          </PlainRow>
          <Text
            label={`${name}'s model`}
            hint="A fast one keeps replies quick."
            value={settings.localInterviewerModel}
            placeholder={aiInfo?.models.interviewer ?? "sonnet"}
            onChange={(v) => set("localInterviewerModel", v)}
          />
          <Text
            label="Judge's model"
            hint="Claude Code: sonnet, opus, haiku. Codex: sol, astra, terra, luna. Or a full model name."
            value={settings.localJudgeModel}
            placeholder={aiInfo?.models.judge ?? "opus"}
            onChange={(v) => set("localJudgeModel", v)}
          />
        </Group>
      ) : (
        <>
          <Group title="API keys">
            <Text
              label="OpenRouter"
              hint="For the interviewer, questions and judge."
              type="password"
              placeholder="sk-or-..."
              value={settings.openRouterApiKey}
              error={errorOf("openRouterApiKey")}
              onChange={(v) => set("openRouterApiKey", v)}
            />
            <Text
              label="Gemini"
              hint="For writing down what you say."
              type="password"
              placeholder="AIza..."
              value={settings.geminiApiKey}
              error={errorOf("geminiApiKey")}
              onChange={(v) => set("geminiApiKey", v)}
            />
          </Group>
          <Group title="Models">
            <Text label="Fast" hint="Interviewer and questions." value={settings.fastModel} onChange={(v) => set("fastModel", v)} />
            <Text label="Smart" hint="Judge." value={settings.smartModel} onChange={(v) => set("smartModel", v)} />
            <Text label="Transcription" hint="From Gemini." value={settings.audioModel} onChange={(v) => set("audioModel", v)} />
          </Group>
        </>
      )}
      <Group title="What the AI does">
        <Switch label="Interviews you" on={settings.enableChatbot} onChange={(on) => set("enableChatbot", on)} />
        <Switch label="Writes new questions" on={settings.enableQuestionGen} onChange={(on) => set("enableQuestionGen", on)} />
        <Switch label="Scores your interviews" on={settings.enableJudge} onChange={(on) => set("enableJudge", on)} />
      </Group>
    </>
  );
}

function SavedSection({ settings, set }: SectionProps) {
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [note, setNote] = useState<string>();
  useBackClosesDialog(phoneOpen);

  async function restore() {
    setRestoring(true);
    try {
      const result = await restoreFromBackup();
      setNote(
        result.restored > 0
          ? restoredText(result)
          : result.found > 0
            ? "Everything in your backup folder is already here."
            : "Your backup folder has no interviews yet.",
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't restore from the backup folder.");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <>
      <Group title="On this computer">
        <Switch label="Back up to disk" on={settings.backupEnabled} onChange={(on) => set("backupEnabled", on)} />
        <Text
          label="Folder"
          hint="Plain files, inside your home folder."
          value={settings.backupDir}
          placeholder="~/SolveOutLoud"
          onChange={(v) => set("backupDir", v)}
        />
        <PlainRow label="Restore from backup" hint={note ?? "Brings back any interview that's missing here."}>
          <Button variant="outline" size="sm" onClick={() => void restore()} disabled={restoring}>
            {restoring ? "Restoring…" : "Restore"}
          </Button>
        </PlainRow>
      </Group>
      <Group title="Scorecards">
        <PlainRow label="Read them on your phone" hint="On the same Wi-Fi.">
          <Button variant="outline" size="sm" onClick={() => setPhoneOpen(true)}>
            Set up
          </Button>
        </PlainRow>
        <Switch
          label="Save to a git repo"
          hint="Scores every session, then commits and pushes the scorecard with your own git."
          on={settings.feedbackEnabled}
          onChange={(on) => set("feedbackEnabled", on)}
        />
        {settings.feedbackEnabled ? (
          <>
            <Text
              label="Repo"
              hint="Its folder on this computer."
              value={settings.feedbackRepoPath}
              placeholder="~/my-notes-repo"
              onChange={(v) => set("feedbackRepoPath", v)}
            />
            <Text
              label="Folder in the repo"
              value={settings.feedbackFolder}
              placeholder="interview-feedback"
              onChange={(v) => set("feedbackFolder", v)}
            />
          </>
        ) : null}
      </Group>
      {phoneOpen ? (
        <PhoneReviewDialog backupDir={settings.backupDir} backupEnabled={settings.backupEnabled} onClose={() => setPhoneOpen(false)} />
      ) : null}
    </>
  );
}

const PARTS: Record<SectionId, (props: SectionProps) => JSX.Element> = {
  interview: InterviewSection,
  voice: VoiceSection,
  ai: AiSection,
  saved: SavedSection,
};

/** Every setting, a section at a time. A change is saved as you make it, so there's nothing to press. */
export function SettingsPage({ overInterview, onBack }: { overInterview: boolean; onBack: () => void }) {
  const { settings, updateSettings } = useSettings();
  const [section, setSection] = useState<SectionId>("interview");
  const Section = PARTS[section];
  return (
    <div className="settings-page">
      <div className="settings-layout">
        <header className="home-header">
          <div>
            <h1>Settings</h1>
            <p>Changes are saved as you make them.</p>
          </div>
          <Button variant="outline" onClick={onBack}>
            <ChevronLeft size={15} /> {overInterview ? "Back to your interview" : "Back"}
          </Button>
        </header>
        <nav className="settings-nav" aria-label="Settings">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => setSection(id)}>
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </nav>
        <main key={section}>
          <Section settings={settings} set={(key, value) => updateSettings({ [key]: value })} name={settings.interviewerName || "Hobbs"} />
        </main>
      </div>
    </div>
  );
}
