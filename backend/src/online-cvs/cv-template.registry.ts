export type CvTemplateAccessTier = 'FREE' | 'PREMIUM';
export type AiCvDraftTemplateType = 'template1' | 'template2';

export interface CvTemplateDefinition {
  id: string;
  name: string;
  description: string;
  accessTier: CvTemplateAccessTier;
  isDefault: boolean;
  aiTemplateType: AiCvDraftTemplateType;
  defaultFontFamily: string;
  isActive: boolean;
}

/**
 * Single source of truth for online CV templates and their access tier.
 * Adding a new template only requires adding an entry here, its Handlebars
 * template under `templates/<id>.hbs`, and its frontend editor/preview components.
 */
export const CV_TEMPLATE_REGISTRY: readonly CvTemplateDefinition[] = [
  {
    id: 'template1',
    name: 'Tiêu chuẩn ATS',
    description: 'Bố cục 1 cột tối ưu ATS, rõ ràng và mạch lạc.',
    accessTier: 'FREE',
    isDefault: true,
    aiTemplateType: 'template1',
    defaultFontFamily: 'times',
    isActive: true,
  },
  {
    id: 'template2',
    name: 'Hiện đại 2 Cột (Modern Timeline)',
    description: 'Bố cục 2 cột năng động với dòng thời gian trực quan.',
    accessTier: 'PREMIUM',
    isDefault: false,
    aiTemplateType: 'template2',
    defaultFontFamily: 'inter',
    isActive: true,
  },
  {
    id: 'template3',
    name: 'Tối Giản Hiện Đại (Minimalist Executive)',
    description:
      'Bố cục tối giản chuyên nghiệp với cột thời gian tách biệt và đường kẻ sắc nét.',
    accessTier: 'FREE',
    isDefault: false,
    aiTemplateType: 'template1',
    defaultFontFamily: 'inter',
    isActive: true,
  },
] as const;

export const ACTIVE_CV_TEMPLATE_IDS: readonly string[] = CV_TEMPLATE_REGISTRY
  .filter((tpl) => tpl.isActive)
  .map((tpl) => tpl.id);

export function getActiveCvTemplates(): CvTemplateDefinition[] {
  return CV_TEMPLATE_REGISTRY.filter((tpl) => tpl.isActive).map((tpl) => ({
    ...tpl,
  }));
}

export function getCvTemplate(
  templateId: string | null | undefined,
): CvTemplateDefinition | undefined {
  if (typeof templateId !== 'string') return undefined;
  return CV_TEMPLATE_REGISTRY.find((tpl) => tpl.id === templateId);
}

export function getDefaultFreeCvTemplate(): CvTemplateDefinition {
  const defaultTpl = CV_TEMPLATE_REGISTRY.find(
    (tpl) => tpl.isActive && tpl.isDefault && tpl.accessTier === 'FREE',
  );
  if (defaultTpl) return defaultTpl;
  const firstFree = CV_TEMPLATE_REGISTRY.find(
    (tpl) => tpl.isActive && tpl.accessTier === 'FREE',
  );
  return firstFree ?? CV_TEMPLATE_REGISTRY[0];
}

export function isValidActiveCvTemplate(
  templateId: string | null | undefined,
): boolean {
  const tpl = getCvTemplate(templateId);
  return Boolean(tpl && tpl.isActive);
}

export function isPremiumCvTemplate(
  templateId: string | null | undefined,
): boolean {
  const tpl = getCvTemplate(templateId);
  if (!tpl) return false;
  return tpl.accessTier === 'PREMIUM';
}

export function resolveAiTemplateType(
  templateId: string | null | undefined,
): AiCvDraftTemplateType {
  const tpl = getCvTemplate(templateId);
  if (tpl) return tpl.aiTemplateType;
  return getDefaultFreeCvTemplate().aiTemplateType;
}
