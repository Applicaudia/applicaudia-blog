// @ts-check
/**
 * Single source of truth for the blog's IndexNow key + verification location
 * (house pattern ported from the root repo's scripts/indexnow_key.mjs).
 *
 * The key file `<key>.txt` is committed and deployed to the applicaudia.se
 * webroot by the ROOT repo's SFTP batchfile — this blog repo reuses it, since
 * IndexNow keys are per-host, not per-repo. No key file deployment happens
 * here; this module only supplies the key constants to submit_indexnow.mjs.
 *
 * @see scripts/submit_indexnow.mjs
 * @see https://www.indexnow.org/documentation
 */
export const INDEXNOW_KEY = 'd05f813f7b02f4bed0c53684ca36ce00';
export const INDEXNOW_HOST = 'applicaudia.se';
export const INDEXNOW_KEY_LOCATION = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`;
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
