/**
 * Result's main button. Only a scan (`fresh`) adds anything. A species that already earned its XP
 * (`repeat`, see isRepeat) is logged as seen again, once a day; one only ever named by the player can
 * still be added, so it starts earning XP. Opened without a scan, an uncaught species is one to hunt.
 */
export type ResultAction = "add" | "again" | "share" | "hunt";

export function resultAction(o: { inDex: boolean; repeat: boolean; fresh: boolean; newDay: boolean }): ResultAction {
	if (!o.fresh) return o.inDex ? "share" : "hunt";
	if (!o.repeat) return "add";
	return o.newDay ? "again" : "share";
}
