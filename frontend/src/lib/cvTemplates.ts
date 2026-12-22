import { useEffect, useState } from "react";
import type { AuthUser } from "../auth/types";
import { onlineCvApi } from "./cvApi";
import type { CvTemplateDefinition } from "./cvTypes";

export const FALLBACK_CV_TEMPLATES: readonly CvTemplateDefinition[] = [
  {
    id: "template1",
    name: "Tiêu chuẩn ATS",
    description: "Bố cục 1 cột tối ưu ATS, rõ ràng và mạch lạc.",
    accessTier: "FREE",
    isDefault: true,
    aiTemplateType: "template1",
    defaultFontFamily: "times",
    isActive: true,
  },
  {
    id: "template2",
    name: "Hiện đại 2 Cột (Modern Timeline)",
    description: "Bố cục 2 cột năng động với dòng thời gian trực quan.",
    accessTier: "PREMIUM",
    isDefault: false,
    aiTemplateType: "template2",
    defaultFontFamily: "inter",
    isActive: true,
  },
  {
    id: "template3",
    name: "Tối Giản Hiện Đại (Minimalist Executive)",
    description:
      "Bố cục tối giản chuyên nghiệp với cột thời gian tách biệt và đường kẻ sắc nét.",
    accessTier: "FREE",
    isDefault: false,
    aiTemplateType: "template1",
    defaultFontFamily: "inter",
    isActive: true,
  },
];

let cachedTemplates: CvTemplateDefinition[] | null = null;
let inflightRequest: Promise<CvTemplateDefinition[]> | null = null;

export function canUseCandidatePremium(
  user: AuthUser | null | undefined,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  if (!user.isPremium) return false;
  if (user.premiumExpiresAt) {
    return new Date(user.premiumExpiresAt).getTime() > Date.now();
  }
  return true;
}

export function getDefaultFreeTemplate(
  templates: readonly CvTemplateDefinition[],
): CvTemplateDefinition {
  const defaultFree = templates.find(
    (tpl) => tpl.isActive && tpl.isDefault && tpl.accessTier === "FREE",
  );
  if (defaultFree) return defaultFree;
  const firstFree = templates.find(
    (tpl) => tpl.isActive && tpl.accessTier === "FREE",
  );
  return firstFree ?? FALLBACK_CV_TEMPLATES[0];
}

export function getTemplateById(
  templates: readonly CvTemplateDefinition[],
  templateId: string | null | undefined,
): CvTemplateDefinition | undefined {
  if (!templateId) return undefined;
  return templates.find((tpl) => tpl.id === templateId && tpl.isActive);
}

export function isPremiumTemplate(
  templates: readonly CvTemplateDefinition[],
  templateId: string | null | undefined,
): boolean {
  const tpl = getTemplateById(templates, templateId);
  if (!tpl) return false;
  return tpl.accessTier === "PREMIUM";
}

export function useCvTemplates(): {
  templates: CvTemplateDefinition[];
  isLoaded: boolean;
} {
  const [templates, setTemplates] = useState<CvTemplateDefinition[]>(
    () => cachedTemplates ?? [...FALLBACK_CV_TEMPLATES],
  );
  const [isLoaded, setIsLoaded] = useState<boolean>(
    () => cachedTemplates !== null,
  );

  useEffect(() => {
    let active = true;
    if (cachedTemplates) {
      setTemplates(cachedTemplates);
      setIsLoaded(true);
      return () => {
        active = false;
      };
    }

    if (!inflightRequest) {
      inflightRequest = onlineCvApi
        .getTemplates()
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            cachedTemplates = data.filter((tpl) => tpl.isActive);
            return cachedTemplates;
          }
          return [...FALLBACK_CV_TEMPLATES];
        })
        .catch(() => [...FALLBACK_CV_TEMPLATES])
        .finally(() => {
          inflightRequest = null;
        });
    }

    void inflightRequest.then((result) => {
      if (!active) return;
      setTemplates(result);
      setIsLoaded(true);
    });

    return () => {
      active = false;
    };
  }, []);

  return { templates, isLoaded };
}
