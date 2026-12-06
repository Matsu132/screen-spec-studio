import type { Screen, SpecStatus } from './types.js';

export function screenCategories(screens: Screen[]): string[] {
  return [...new Set(screens.map(screen=>screen.category))].sort((a,b)=>a.localeCompare(b,'ja'));
}

export function categoryLabel(category: string): string {
  return category===''?'（空欄）':category;
}

export function filterScreens(screens: Screen[], query: string, category: string | null, status: SpecStatus | 'all'): Screen[] {
  const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return screens.filter(screen=>{
    if(category!==null&&screen.category!==category)return false;
    if(status!=='all'&&screen.status!==status)return false;
    const searchable=[screen.title,screen.id,screen.category,screen.description,...screen.fields.map(field=>field.label),...screen.behaviors.map(behavior=>behavior.title)].join(' ').toLocaleLowerCase();
    return terms.every(term=>searchable.includes(term));
  });
}
