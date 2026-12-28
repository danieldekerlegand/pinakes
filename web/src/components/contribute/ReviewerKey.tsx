import { Input } from "@/components/ui/input";
import { heldKey, setKey } from "@/lib/write-with-key";

/** Where a reviewer gives the key that decisions may need. */
export const ReviewerKey = ({ className }: { className?: string }) => (
  <label className={`block font-medium ${className ?? ""}`}>Your key, if this atlas asks for one
    <Input type="password" autoComplete="off" defaultValue={heldKey()} onChange={(event) => setKey(event.target.value)} className="mt-1.5 h-11 font-normal md:text-base" />
  </label>
);
