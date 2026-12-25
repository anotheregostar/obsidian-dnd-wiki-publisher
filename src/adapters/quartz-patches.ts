import { fail } from '../core/model.js';
/** Narrow compatibility patch to pinned Quartz 4.5.2, applied only to each scratch engine. */
export function patchQuartzSearch(source:string) {
 const before='title: searchType === "tags" ? data[slug].title : highlight(term, data[slug].title ?? ""),';
 const after='title: searchType === "tags" ? escapeHTML(data[slug].title ?? "") : highlight(term, escapeHTML(data[slug].title ?? "")),';
 if(source.split(before).length!==2)fail('QUARTZ_SEARCH_PATCH_MISMATCH');
 return 'import { escapeHTML } from "../../util/escape"\n'+source.replace(before,after);
}

