import { Fragment, type ReactNode } from 'react';
import type { AppModuleId } from './moduleCatalog';

interface ModuleStackProps {
  moduleIds: readonly AppModuleId[];
  modules: Partial<Record<AppModuleId, ReactNode>>;
}

export function ModuleStack({ moduleIds, modules }: ModuleStackProps) {
  return moduleIds.map((moduleId) => {
    const module = modules[moduleId];
    return module === null || module === undefined ? null : <Fragment key={moduleId}>{module}</Fragment>;
  });
}
