import { useEffect, useRef, useState } from "react";
import { acrossView, type Site } from "@/lib/ar/around";

type Compass = DeviceOrientationEvent & { webkitCompassHeading?: number };
type AskFirst = { requestPermission?: () => Promise<"granted" | "denied"> };

/** iPhones ask before they tell which way they face, and only in answer to a tap. */
export const askForCompass = async () =>
  (await (globalThis.DeviceOrientationEvent as AskFirst | undefined)?.requestPermission?.().catch(() => "denied" as const)) !== "denied";

/** The camera's picture, with the name of each site where it lies as the phone turns. */
export function CameraView({ sites }: { sites: Site[] }) {
  const video = useRef<HTMLVideoElement>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [trouble, setTrouble] = useState("");

  useEffect(() => {
    let stream: MediaStream | undefined;
    let over = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then(
      (found) => {
        if (over) return found.getTracks().forEach((track) => track.stop());
        stream = found;
        if (video.current) video.current.srcObject = found;
      },
      () => setTrouble("The camera did not open. Allow it for this page and try again."),
    );
    return () => { over = true; stream?.getTracks().forEach((track) => track.stop()); };
  }, []);

  useEffect(() => {
    const turn = (event: Event) => {
      const { webkitCompassHeading, absolute, alpha } = event as Compass;
      if (webkitCompassHeading !== undefined) setHeading(webkitCompassHeading);
      else if (absolute && alpha !== null) setHeading((360 - alpha) % 360);
    };
    const kinds = ["deviceorientationabsolute", "deviceorientation"];
    kinds.forEach((kind) => window.addEventListener(kind, turn));
    return () => kinds.forEach((kind) => window.removeEventListener(kind, turn));
  }, []);

  if (trouble) return <p role="alert" className="text-destructive">{trouble}</p>;
  const ahead = heading === null ? [] : sites.flatMap((site) => {
    const across = acrossView(site.bearing, heading);
    return across === null ? [] : [{ ...site, across }];
  });
  return (
    <div className="relative aspect-[3/4] max-h-[70vh] w-full overflow-hidden rounded-lg bg-black" data-testid="camera-view">
      <video ref={video} autoPlay muted playsInline className="absolute inset-0 h-full w-full object-cover" />
      {ahead.map(({ id, name, km, across }, i) => (
        <p key={id} className="absolute -translate-x-1/2 whitespace-nowrap rounded-md bg-black/70 px-2.5 py-1 text-sm text-white" style={{ left: `${across * 100}%`, top: `${18 + (i % 6) * 11}%` }}>
          {name}, {Math.round(km).toLocaleString("en")} km
        </p>
      ))}
      {ahead.length === 0 && (
        <p className="absolute inset-x-4 bottom-4 rounded-md bg-black/70 px-3 py-2 text-center text-white">
          {heading === null ? "Waiting for the compass. This needs a phone that knows which way it faces." : "Nothing on record that way. Turn slowly."}
        </p>
      )}
    </div>
  );
}
