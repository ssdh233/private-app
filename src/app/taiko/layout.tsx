import { TaikoAdd } from "./taiko-add";

export default function TaikoLayout({ children }: LayoutProps<"/taiko">) {
  return <TaikoAdd>{children}</TaikoAdd>;
}
