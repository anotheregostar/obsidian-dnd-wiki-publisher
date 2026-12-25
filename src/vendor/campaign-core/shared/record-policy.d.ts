export function isPublicRecord(value:unknown):boolean;
export function isHidden(value:unknown):boolean;
export function isSessionRecord(value:unknown,date:string,options?:{allowSnapshot?:boolean;prefix?:boolean}):boolean;
export function matchesRecordDate(value:unknown,date:string,options?:{prefix?:boolean}):boolean;
