/**
 * The on-device species-ID model. One place for its user-facing name and
 * facts so Brains, Credits, licences, the GBIF export and the "no match"
 * screen can never disagree. `id` is the model file shipped in the region
 * pack (packs/models/<id>.pte); `sizeMb` is that file.
 */
export const VISION_MODEL = {
	name: "BugNet",
	id: "nh-3k-v1",
	sizeMb: 25,
	/** All species the model knows; each region pack names the ones seen there (see regions.ts). */
	species: 3477,
} as const;

/** Name + exact model id, for places that cite the model (exports, licences). */
export const VISION_MODEL_LABEL = `${VISION_MODEL.name} ${VISION_MODEL.id}`;
