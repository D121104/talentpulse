import type React from 'react';
import type { CVTemplateType } from '../../../../lib/cvTypes';
import type { CVEditorTemplateProps } from '../CVTemplateProps';
import { Template1ClassicATS } from './Template1ClassicATS';
import { Template2ModernTimeline } from './Template2ModernTimeline';
import { Template3MinimalistExecutive } from './Template3MinimalistExecutive';

export const CV_EDITOR_TEMPLATES: Record<
  CVTemplateType,
  React.ComponentType<CVEditorTemplateProps>
> = {
  template1: Template1ClassicATS,
  template2: Template2ModernTimeline,
  template3: Template3MinimalistExecutive,
};

export {
  Template1ClassicATS,
  Template2ModernTimeline,
  Template3MinimalistExecutive,
};
export type { CVEditorTemplateProps };
