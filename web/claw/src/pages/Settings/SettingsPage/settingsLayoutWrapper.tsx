import type { ComponentType } from "react";
import SettingsLayout from "./index";

export function settingsLayoutWrapper<P extends object>(
  Inner: ComponentType<P>,
): ComponentType<P> {
  return function WrappedSettingsPage(props: P) {
    return (
      <SettingsLayout>
        <Inner {...props} />
      </SettingsLayout>
    );
  };
}
