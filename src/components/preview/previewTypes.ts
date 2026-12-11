import type {
  DesignSystemSpec,
  ModeGradients,
  ModePalette,
  ModeShadows,
  PreviewThemeMode,
} from '../../types/designSystem';

export interface PreviewContextProps {
  system: DesignSystemSpec;
  previewMode: PreviewThemeMode;
  p: ModePalette;
  g: ModeGradients;
  s: ModeShadows;
  displayFontFamily: string;
  bodyFontFamily: string;
  monoFontFamily: string;
  stepSize: (token: string) => string;
  onJumpToCode: () => void;
  compact?: boolean;
}
