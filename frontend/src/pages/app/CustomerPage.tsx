import { useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ProfileForm } from "@/components/ProfileForm";
import { estimateMatches, useStore } from "@/lib/store";
import { AppShell } from "@/components/layout/AppShell";

export function CustomerPage() {
  const { profile, loaded, save, readWebsite } = useStore();
  const [draft, setDraft] = useState(profile);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile);

  // Live mode loads the profile after the first render.
  useEffect(() => {
    if (loaded) setDraft(profile);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const readAgain = async () => {
    setBusy(true);
    const p = await readWebsite(profile.website);
    setBusy(false);
    if (!p) return;
    const { pagesRead: _pages, ...next } = p;
    void _pages;
    setDraft({ ...next, website: profile.website || next.website, exclude: draft.exclude });
    toast("Drafted a new profile from your website. Review it, then save.");
  };

  const saveDraft = async () => {
    setBusy(true);
    if (await save({ profile: { ...draft, status: "confirmed" } })) toast.success("Saved. The next run uses this profile.");
    setBusy(false);
  };

  return (
    <AppShell
      route="customer"
      title="Ideal customer"
      sub={<>{profile.website ? <>Drafted from {profile.website}. </> : null}Changes apply from the next run, about {estimateMatches(draft)} businesses.</>}
      actions={
        <>
          <Button variant="outline" disabled={busy || !profile.website} onClick={readAgain}><RefreshCw className="size-4" />Read website again</Button>
          <Button disabled={!dirty || busy || !draft.offer.trim()} onClick={saveDraft}><Save className="size-4" />Save changes</Button>
        </>
      }
    >
      <div className="max-w-[1000px] px-5 py-8 sm:px-8">
        <ProfileForm value={draft} onChange={setDraft} />
      </div>
    </AppShell>
  );
}
