export interface Counterpart {path:string;basename:string}
export interface Interaction {date:string;interaction:string;change?:string[];locations?:string[];events?:string[];participants?:string[];notes?:string[];outcome?:string[]}
export interface ManualEntry {target:string;kind:string;status:string;description:string;notes:string;label?:string;statusLabel?:string;badge?:string}
export interface DatedGroup {counterpart:Counterpart;statusLabel:string;description:string;history:Interaction[];badge?:string}
export interface PresentedGroup extends DatedGroup {hasDated:boolean;manualEntries:ManualEntry[];manualOverride?:boolean;manualSource?:ManualEntry;hidden?:boolean}
export function projectReadOnly(groups:DatedGroup[],fm:Record<string,unknown>,resolve:(ref:unknown)=>Counterpart|undefined,ownerPath:string,preferences:Record<string,unknown>):PresentedGroup[];
