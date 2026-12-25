import { STRONG_STORY, type Theme } from "../../../entities/leadership";

/** What interviewers listen for, in plain words: for any story, or for one on this theme. */
export function StrongStory({ theme }: { theme?: Theme }) {
  return (
    <ul className="strong-story">
      {(theme?.strong ?? STRONG_STORY).map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}
