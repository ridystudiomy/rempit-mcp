import * as admin from 'firebase-admin';

if (!admin.apps.length) {
  admin.initializeApp();
}

export { getUploadUrl } from './handlers/media';
export { oauthStart, oauthCallback } from './handlers/oauth';
export { accounts } from './handlers/accounts';
export { posts } from './handlers/posts';
export { publishCron } from './workers/publishCron';
export { maintCron } from './workers/maintCron';
