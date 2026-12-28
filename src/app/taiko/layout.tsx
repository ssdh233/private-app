import { PlayTimes } from "./play-times";
import { TaikoAdd } from "./taiko-add";

export default function TaikoLayout({ children }: LayoutProps<"/taiko">) {
  return (
    <PlayTimes>
      <TaikoAdd>{children}</TaikoAdd>
    </PlayTimes>
  );
}
