const MODULE_EVENTS = Object.freeze({
  AUTH_CHANGED: 'oper1one:auth-changed',
  USER_PROFILE_UPDATED: 'oper1one:user-profile-updated',
  FEED_POST_CREATED: 'oper1one:feed-post-created',
  ADMIN_RECORD_UPDATED: 'oper1one:admin-record-updated'
});

function publishModuleEvent(name, detail = {}) {
  if (!Object.values(MODULE_EVENTS).includes(name)) {
    throw new TypeError(`Unknown Oper1one module event: ${name}`);
  }
  document.dispatchEvent(new CustomEvent(name, { detail }));
}

if (typeof module !== 'undefined') {
  module.exports = { MODULE_EVENTS, publishModuleEvent };
}
