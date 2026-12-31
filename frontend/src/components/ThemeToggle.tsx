import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTheme, useIsDark } from "@/lib/theme";

export function ThemeToggle() {
  const dark = useIsDark();
  return (
    <Button variant="ghost" size="icon" className="size-10 rounded-full" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => setTheme(!dark)}>
      {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </Button>
  );
}
