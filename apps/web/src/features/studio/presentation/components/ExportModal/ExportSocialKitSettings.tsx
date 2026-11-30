import type { SocialAspectRatio } from '@vibestage/contracts';
import { SegmentedControl, type SegmentedOption } from '@web/shared/ui/SegmentedControl.js';

export type ExportMode = 'single' | 'carousel';
type ResolutionChoice = '1x' | '2x' | '4x';
type SignatureChoice = 'platform_badge' | 'custom_handle' | 'none';

const MODE_OPTIONS: readonly SegmentedOption<ExportMode>[] = [
  { value: 'single', label: 'Single Image', testId: 'export-mode-single' },
  { value: 'carousel', label: 'Carousel ZIP (2–10)', testId: 'export-mode-carousel' },
];

const ASPECT_OPTIONS: readonly SegmentedOption<SocialAspectRatio>[] = [
  { value: '1:1', label: '1:1', sublabel: '1080×1080', testId: 'export-ratio-1x1' },
  { value: '4:5', label: '4:5', sublabel: '1080×1350', testId: 'export-ratio-4x5' },
  { value: '16:9', label: '16:9', sublabel: '1920×1080', testId: 'export-ratio-16x9' },
];

const SCALE_OPTIONS: readonly SegmentedOption<ResolutionChoice>[] = [
  { value: '1x', label: '1x Standard', sublabel: 'Free', testId: 'export-scale-1x' },
  { value: '2x', label: '2x Retina', badge: 'PRO', locked: true, testId: 'export-scale-2x' },
  { value: '4x', label: '4x Ultra', badge: 'PRO', locked: true, testId: 'export-scale-4x' },
];

const SIGNATURE_OPTIONS: readonly SegmentedOption<SignatureChoice>[] = [
  { value: 'platform_badge', label: 'Made with VibeStage', testId: 'export-sig-platform' },
  {
    value: 'custom_handle',
    label: '@custom_handle',
    badge: 'PRO',
    locked: true,
    testId: 'export-sig-custom',
  },
  { value: 'none', label: 'None', badge: 'PRO', locked: true, testId: 'export-sig-none' },
];

interface ExportSocialKitSettingsProps {
  readonly mode: ExportMode;
  readonly aspectRatio: SocialAspectRatio;
  readonly disabled: boolean;
  readonly proNotice: string | null;
  readonly waitlistJoined: boolean;
  readonly onModeChange: (mode: ExportMode) => void;
  readonly onAspectRatioChange: (ratio: SocialAspectRatio) => void;
  readonly onLockedFeatureClick: (featureLabel: string) => void;
  readonly onJoinProWaitlist: () => void;
}

function ProFeatureBanner(props: {
  readonly notice: string;
  readonly waitlistJoined: boolean;
  readonly onJoin: () => void;
}) {
  return (
    <div className="vs-export-pro-notice" role="status" data-testid="export-pro-notice">
      <p className="vs-export-pro-notice__text">
        <strong>Pro $9/mo</strong> unlocks {props.notice}, 2x/4x Ultra resolution, and custom corner
        signatures.
      </p>
      <button
        type="button"
        className="vs-export-btn-pro"
        data-testid="export-pro-waitlist-btn"
        disabled={props.waitlistJoined}
        onClick={props.onJoin}
      >
        {props.waitlistJoined ? 'On Pro $9/mo Early Access List' : 'Upgrade to Pro $9/mo'}
      </button>
    </div>
  );
}

export function ExportSocialKitSettings(props: ExportSocialKitSettingsProps) {
  return (
    <div className="vs-export-settings">
      <div className="vs-export-field">
        <span className="vs-export-label">Export Mode</span>
        <SegmentedControl
          ariaLabel="Export mode"
          options={MODE_OPTIONS}
          value={props.mode}
          disabled={props.disabled}
          onChange={props.onModeChange}
        />
      </div>
      <div className="vs-export-field">
        <span className="vs-export-label">Aspect Ratio</span>
        <SegmentedControl
          ariaLabel="Aspect ratio"
          options={ASPECT_OPTIONS}
          value={props.aspectRatio}
          disabled={props.disabled}
          onChange={props.onAspectRatioChange}
        />
      </div>
      <div className="vs-export-field">
        <span className="vs-export-label">Resolution</span>
        <SegmentedControl
          ariaLabel="Output resolution"
          options={SCALE_OPTIONS}
          value="1x"
          disabled={props.disabled}
          onChange={() => {}}
          onLockedSelect={(opt) => props.onLockedFeatureClick(`${opt.label} export`)}
        />
      </div>
      <div className="vs-export-field">
        <span className="vs-export-label">Corner Signature</span>
        <SegmentedControl
          ariaLabel="Corner signature"
          options={SIGNATURE_OPTIONS}
          value="platform_badge"
          disabled={props.disabled}
          onChange={() => {}}
          onLockedSelect={(opt) => props.onLockedFeatureClick(`Corner signature "${opt.label}"`)}
        />
      </div>
      {props.proNotice ? (
        <ProFeatureBanner
          notice={props.proNotice}
          waitlistJoined={props.waitlistJoined}
          onJoin={props.onJoinProWaitlist}
        />
      ) : null}
    </div>
  );
}
