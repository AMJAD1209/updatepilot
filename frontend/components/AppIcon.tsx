import {
  Archive,
  Boxes,
  Coffee,
  Code2,
  Cpu,
  Flame,
  Gamepad2,
  GitBranch,
  Globe2,
  Package,
  Ship,
  Video,
  type LucideIcon,
} from "lucide-react";

type AppIconProps = {
  name: string;
  publisher?: string | null;
  packageId?: string | null;
  size?: "sm" | "md";
};

type IconDefinition = {
  label: string;
  color: string;
  background: string;
  icon?: LucideIcon;
  mark?: "microsoft" | "chrome" | "node" | "adobe" | "spotify" | "vlc" | "nvidia";
};

const knownApps: Array<{ match: RegExp; definition: IconDefinition }> = [
  { match: /visual studio|vs code|vscode/i, definition: { label: "Visual Studio", color: "#7b4bd2", background: "#f0eafe", icon: Code2 } },
  { match: /\.net|dotnet/i, definition: { label: ".NET", color: "#512bd4", background: "#eee9ff", icon: Code2 } },
  { match: /edge|microsoft edge/i, definition: { label: "Edge", color: "#087f8c", background: "#e6f8f6", icon: Globe2 } },
  { match: /microsoft|windows|office|onedrive|outlook|teams/i, definition: { label: "Microsoft", color: "#1676d2", background: "#e8f3ff", mark: "microsoft" } },
  { match: /\bgit\b/i, definition: { label: "Git", color: "#e94e31", background: "#fff0eb", icon: GitBranch } },
  { match: /chrome|google chrome/i, definition: { label: "Chrome", color: "#4285f4", background: "#edf4ff", mark: "chrome" } },
  { match: /firefox|mozilla/i, definition: { label: "Firefox", color: "#e45b19", background: "#fff1e8", icon: Flame } },
  { match: /node\.?js|nodejs/i, definition: { label: "Node.js", color: "#4b8b37", background: "#eef8e9", mark: "node" } },
  { match: /python/i, definition: { label: "Python", color: "#3776ab", background: "#eaf3fb", icon: Code2 } },
  { match: /docker/i, definition: { label: "Docker", color: "#1687c9", background: "#e7f5fd", icon: Ship } },
  { match: /mongo(db)?/i, definition: { label: "MongoDB", color: "#16854a", background: "#e9f7ef", icon: Boxes } },
  { match: /notepad\+\+/i, definition: { label: "Notepad++", color: "#4d8c4a", background: "#edf7eb", icon: Code2 } },
  { match: /adobe|acrobat|photoshop|illustrator/i, definition: { label: "Adobe", color: "#e3282b", background: "#fff0f0", mark: "adobe" } },
  { match: /zoom/i, definition: { label: "Zoom", color: "#2d8cff", background: "#edf5ff", icon: Video } },
  { match: /discord/i, definition: { label: "Discord", color: "#5865f2", background: "#eff0ff", icon: Gamepad2 } },
  { match: /spotify/i, definition: { label: "Spotify", color: "#168b4b", background: "#e9f8ef", mark: "spotify" } },
  { match: /\bvlc\b|videolan/i, definition: { label: "VLC", color: "#ed7d19", background: "#fff3e7", mark: "vlc" } },
  { match: /7-?zip/i, definition: { label: "7-Zip", color: "#3978be", background: "#edf4fc", icon: Archive } },
  { match: /\bintel\b/i, definition: { label: "Intel", color: "#0875c9", background: "#e9f4fd", icon: Cpu } },
  { match: /nvidia/i, definition: { label: "NVIDIA", color: "#65a30d", background: "#f0f7e5", mark: "nvidia" } },
  { match: /\bamd\b|advanced micro devices/i, definition: { label: "AMD", color: "#d73535", background: "#fff0f0", icon: Cpu } },
  { match: /\bjava\b|jdk|jre/i, definition: { label: "Java", color: "#d45a32", background: "#fff1eb", icon: Coffee } },
  { match: /steam/i, definition: { label: "Steam", color: "#285b91", background: "#edf3fa", icon: Gamepad2 } },
];

const publisherApps: Array<{ match: RegExp; definition: IconDefinition }> = [
  { match: /microsoft/i, definition: { label: "Microsoft", color: "#1676d2", background: "#e8f3ff", mark: "microsoft" } },
  { match: /google/i, definition: { label: "Google", color: "#4285f4", background: "#edf4ff", mark: "chrome" } },
  { match: /mozilla/i, definition: { label: "Mozilla", color: "#e45b19", background: "#fff1e8", icon: Flame } },
  { match: /adobe/i, definition: { label: "Adobe", color: "#e3282b", background: "#fff0f0", mark: "adobe" } },
  { match: /oracle/i, definition: { label: "Oracle", color: "#d73535", background: "#fff0f0", icon: Coffee } },
];

const palette = [
  ["#4263eb", "#edf1ff"],
  ["#7c3aed", "#f2ecff"],
  ["#087f8c", "#e7f7f7"],
  ["#c2416c", "#fff0f4"],
  ["#16854a", "#eaf7ef"],
  ["#c05b17", "#fff2e8"],
  ["#3978be", "#edf4fc"],
  ["#6254a8", "#f0effb"],
];

function hashName(value: string) {
  let hash = 0;
  for (const character of value.toLowerCase()) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return Math.abs(hash);
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] || "?").slice(0, 2).toUpperCase();
}

function BrandMark({ mark }: { mark: NonNullable<IconDefinition["mark"]> }) {
  if (mark === "microsoft") {
    return <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M1 2h8v8H1zM11 2h8v8h-8zM1 12h8v8H1zM11 12h8v8h-8z" /></svg>;
  }
  if (mark === "chrome") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#34a853" /><path d="M2.8 7A10 10 0 0 1 21 6H11.4a6.1 6.1 0 0 0-5.3 3.1z" fill="#ea4335" /><path d="M21 6a10 10 0 0 1-8.6 16L17 14a6 6 0 0 0-5.6-8z" fill="#fbbc04" /><circle cx="12" cy="12" r="4.3" fill="#4285f4" stroke="white" strokeWidth="1.5" /></svg>;
  }
  if (mark === "node") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.2 21.3 7.5v9L12 21.8l-9.3-5.3v-9L12 2.2Zm0 2.4L5 8.5v7l7 4 7-4v-7l-7-3.9Zm-3.1 4.7h6.2v1.8h-2.2v5.2h-1.8v-5.2H8.9V9.3Z" /></svg>;
  }
  if (mark === "adobe") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 3h7L2 21V3Zm13 0h7v18L15 3Zm-3.2 10h2.4l3.2 8h-2.3l-.6-1.8h-3l-.6 1.8H8.6l3.2-8Zm1.2 2.2-.9 2.2h1.7l-.8-2.2Z" /></svg>;
  }
  if (mark === "spotify") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="M6.5 9.3c3.9-1.2 8.5-.8 11.4 1" fill="none" stroke="var(--app-icon-bg)" strokeLinecap="round" strokeWidth="1.6" /><path d="M7.2 12.2c3.3-1 7.2-.6 9.7.9M8 15c2.6-.7 5.4-.4 7.4.8" fill="none" stroke="var(--app-icon-bg)" strokeLinecap="round" strokeWidth="1.4" /></svg>;
  }
  if (mark === "vlc") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10.1 3.1a2 2 0 0 1 3.8 0l.6 2H9.5l.6-2ZM8.9 7h6.2l1.2 4H7.7l1.2-4Zm-1.8 6h9.8l1.2 4H5.9l1.2-4Zm-2.5 6h14.8l1 2H3.6l1-2Z" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 8.1c4.1-3.4 15.9-3.8 20 0-1.8-1-3.6-1.4-5.4-1.4l4.7 5.1c-1.2 4.8-5.4 8.2-10.4 8.2-5.8 0-10.5-4.7-10.5-10.5 0-.5 0-.9.1-1.4l4 4.4c1.2 1.3 2.4 2.1 4 2.5-2.2-2.9-4.3-5.2-6.5-6.9Zm7 4.6c2.1 2.3 3.8 4 5.2 5.1a7 7 0 0 0 3.8-3.2c-2.8-1.4-5.7-2.1-9-1.9Z" /></svg>;
}

export function AppIcon({ name, publisher, packageId, size = "md" }: AppIconProps) {
  const searchable = `${name} ${publisher || ""} ${packageId || ""}`;
  const definition = knownApps.find(({ match }) => match.test(searchable))?.definition
    || publisherApps.find(({ match }) => match.test(publisher || ""))?.definition;
  const style = definition
    ? { color: definition.color, backgroundColor: definition.background, "--app-icon-bg": definition.background } as React.CSSProperties
    : (() => {
        const [color, background] = palette[hashName(name) % palette.length];
        return { color, backgroundColor: background };
      })();
  const Icon = definition?.icon || Package;

  return (
    <span className={`app-icon app-icon-${size}`} style={style} role="img" aria-label={`${definition?.label || name} icon`}>
      {definition?.mark ? <BrandMark mark={definition.mark} /> : definition?.icon ? <Icon aria-hidden="true" /> : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}
