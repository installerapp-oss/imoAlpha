import type { Language } from '../../shared/types';

export interface Translations {
  appName: string;
  tagline: string;
  enterYourPhone: string;
  phoneSubtitle: string;
  termsNotice: string;
  syncContacts: string;
  yourNamePlaceholder: string;
  phoneNumberPlaceholder: string;
  verifyAndContinue: string;
  invalidPhone: string;
  searchCountry: string;
  heroTitle: string;
  heroDesc: string;
  featureHdVoice: string;
  featureHdVoiceDesc: string;
  featureInstantChat: string;
  featureInstantChatDesc: string;
  featureDirectLink: string;
  featureDirectLinkDesc: string;
  tabChats: string;
  tabCalls: string;
  tabContacts: string;
  tabProfile: string;
  searchPlaceholder: string;
  online: string;
  offline: string;
  lastSeen: string;
  typing: string;
  audioCall: string;
  videoCall: string;
  newCall: string;
  inviteFriends: string;
  copyLink: string;
  copied: string;
  noChatsTitle: string;
  noChatsDesc: string;
  noCallsTitle: string;
  noCallsDesc: string;
  noContactsTitle: string;
  noContactsDesc: string;
  addContact: string;
  addByPhone: string;
  addContactNameOptional: string;
  add: string;
  cancel: string;
  close: string;
  typeMessage: string;
  send: string;
  recordingVoice: string;
  voiceMessage: string;
  photoMessage: string;
  calling: string;
  ringing: string;
  incomingAudioCall: string;
  incomingVideoCall: string;
  connecting: string;
  accept: string;
  decline: string;
  endCall: string;
  mute: string;
  unmute: string;
  cameraOn: string;
  cameraOff: string;
  switchCamera: string;
  shareScreen: string;
  stopSharing: string;
  callEnded: string;
  userOffline: string;
  callDeclined: string;
  callBusy: string;
  missedCall: string;
  outgoingCall: string;
  incomingCall: string;
  switchToVideo: string;
  mediaErrorTitle: string;
  mediaErrorDesc: string;
  retryMedia: string;
  continueAudioOnly: string;
  remoteMuted: string;
  remoteCameraOff: string;
  quickCallHubTitle: string;
  quickCallHubDesc: string;
  instantRoomLabel: string;
  createRoomCall: string;
  joinRoomPlaceholder: string;
  joinRoom: string;
  waitingForPeer: string;
  shareRoomHint: string;
  testMicCamera: string;
  stopTest: string;
  micLevel: string;
  cameraPreview: string;
  settingsTitle: string;
  displayName: string;
  aboutStatus: string;
  saveChanges: string;
  saved: string;
  languageLabel: string;
  ringtoneSound: string;
  signOut: string;
  registeredPeople: string;
  callByNumber: string;
  enterPhoneToCall: string;
  dial: string;
  personalLink: string;
  leaveMessage: string;
  voiceNoteTooShort: string;
  today: string;
  yesterday: string;
  openInNewTabHint: string;
}

const en: Translations = {
  appName: 'imo alpha',
  tagline: 'Fast, clear audio & video calls',
  enterYourPhone: 'Enter Your Phone',
  phoneSubtitle: 'Your number and address book are used to connect you with your friends.',
  termsNotice: "By tapping Verify you are agreeing to imo alpha's Terms of Service and Privacy Policy.",
  syncContacts: 'Sync Contacts',
  yourNamePlaceholder: 'Your name',
  phoneNumberPlaceholder: 'Phone number',
  verifyAndContinue: 'Verify & Continue',
  invalidPhone: 'Please enter a valid phone number (6 to 15 digits).',
  searchCountry: 'Search country or code...',
  heroTitle: 'Simple, crystal-clear audio & video calls.',
  heroDesc: 'Connect with family and friends worldwide using just a phone number or a one-tap call link. Lightweight, fast, and built for everyday conversations.',
  featureHdVoice: 'Clear Audio Calls',
  featureHdVoiceDesc: 'Low-latency voice calls right from your browser.',
  featureInstantChat: 'Voice & Photo Chat',
  featureInstantChatDesc: 'Real-time messaging with voice notes and delivery ticks.',
  featureDirectLink: 'One-Tap Call Link',
  featureDirectLinkDesc: 'Share a room link to start an instant video call with anyone.',
  tabChats: 'Chats',
  tabCalls: 'Calls',
  tabContacts: 'Contacts',
  tabProfile: 'Profile',
  searchPlaceholder: 'Search name or phone number...',
  online: 'Online',
  offline: 'Offline',
  lastSeen: 'Last seen',
  typing: 'typing...',
  audioCall: 'Audio Call',
  videoCall: 'Video Call',
  newCall: 'New Call',
  inviteFriends: 'Invite & Call Link',
  copyLink: 'Copy link',
  copied: 'Copied',
  noChatsTitle: 'No conversations yet',
  noChatsDesc: 'Pick a contact, search a phone number, or share your call link to start chatting.',
  noCallsTitle: 'No call history',
  noCallsDesc: 'Your audio and video calls will appear here.',
  noContactsTitle: 'No contacts added yet',
  noContactsDesc: 'Add someone by their phone number or share your imo alpha invite link.',
  addContact: 'Add Contact',
  addByPhone: 'Phone number with country code',
  addContactNameOptional: 'Nickname (optional)',
  add: 'Add',
  cancel: 'Cancel',
  close: 'Close',
  typeMessage: 'Type a message...',
  send: 'Send',
  recordingVoice: 'Recording',
  voiceMessage: 'Voice message',
  photoMessage: 'Photo',
  calling: 'Calling...',
  ringing: 'Ringing...',
  incomingAudioCall: 'Incoming audio call',
  incomingVideoCall: 'Incoming video call',
  connecting: 'Connecting...',
  accept: 'Accept',
  decline: 'Decline',
  endCall: 'End Call',
  mute: 'Mute',
  unmute: 'Unmute',
  cameraOn: 'Camera On',
  cameraOff: 'Camera Off',
  switchCamera: 'Flip Camera',
  shareScreen: 'Share Screen',
  stopSharing: 'Stop Share',
  callEnded: 'Call ended',
  userOffline: 'is currently offline',
  callDeclined: 'Call declined',
  callBusy: 'Line busy',
  missedCall: 'Missed call',
  outgoingCall: 'Outgoing call',
  incomingCall: 'Incoming call',
  switchToVideo: 'Video',
  mediaErrorTitle: 'Camera or microphone blocked',
  mediaErrorDesc: 'Allow microphone and camera permissions in your browser to talk on imo alpha calls.',
  retryMedia: 'Retry access',
  continueAudioOnly: 'Continue audio only',
  remoteMuted: 'Muted',
  remoteCameraOff: 'Camera is off',
  quickCallHubTitle: 'Start an Audio or Video Call',
  quickCallHubDesc: 'Select a conversation on the left, dial any phone number, or share an instant call room link.',
  instantRoomLabel: 'Instant Call Room',
  createRoomCall: 'Start Room Link',
  joinRoomPlaceholder: 'Enter room code (e.g. IMO-4821)',
  joinRoom: 'Join',
  waitingForPeer: 'Waiting for the other person to join...',
  shareRoomHint: 'Send this link to your friend on another phone or tab to connect immediately.',
  testMicCamera: 'Test Camera & Mic',
  stopTest: 'Stop Test',
  micLevel: 'Microphone level',
  cameraPreview: 'Camera preview',
  settingsTitle: 'Profile & Settings',
  displayName: 'Display name',
  aboutStatus: 'About',
  saveChanges: 'Save Changes',
  saved: 'Saved',
  languageLabel: 'Language / ভাষা',
  ringtoneSound: 'Ringtone & call sounds',
  signOut: 'Switch phone number',
  registeredPeople: 'On imo alpha',
  callByNumber: 'Call by number',
  enterPhoneToCall: 'Enter phone number (e.g. +88017...)',
  dial: 'Call',
  personalLink: 'Your personal call link',
  leaveMessage: 'Send a message instead',
  voiceNoteTooShort: 'Recording was too short.',
  today: 'Today',
  yesterday: 'Yesterday',
  openInNewTabHint: 'Tip: Open your link in a second phone or browser tab with another number to test a real 2-way call.',
};

const bn: Translations = {
  appName: 'imo alpha',
  tagline: 'সহজ ও পরিষ্কার অডিও এবং ভিডিও কল',
  enterYourPhone: 'আপনার ফোন নম্বর দিন',
  phoneSubtitle: 'আপনার বন্ধু ও পরিবারের সাথে যুক্ত হতে ফোন নম্বর ব্যবহার করা হবে।',
  termsNotice: 'ভেরিফাই বাটনে ট্যাপ করলে আপনি imo alpha-এর শর্তাবলী ও গোপনীয়তা নীতিতে সম্মত হচ্ছেন।',
  syncContacts: 'কন্টাক্ট সিঙ্ক করুন',
  yourNamePlaceholder: 'আপনার নাম',
  phoneNumberPlaceholder: 'ফোন নম্বর',
  verifyAndContinue: 'ভেরিফাই করুন',
  invalidPhone: 'সঠিক ফোন নম্বর দিন (৬ থেকে ১৫ সংখ্যা)।',
  searchCountry: 'দেশ বা কোড খুঁজুন...',
  heroTitle: 'সহজ, পরিষ্কার অডিও ও ভিডিও কল।',
  heroDesc: 'শুধু ফোন নম্বর অথবা একটি কল লিংকের মাধ্যমে পরিবার ও বন্ধুদের সাথে কথা বলুন। হালকা, দ্রুত এবং প্রতিদিনের যোগাযোগের জন্য তৈরি।',
  featureHdVoice: 'পরিষ্কার অডিও কল',
  featureHdVoiceDesc: 'ব্রাউজার থেকেই সরাসরি কম ল্যাটেন্সিতে কথা বলুন।',
  featureInstantChat: 'ভয়েস ও ছবি চ্যাট',
  featureInstantChatDesc: 'ভয়েস নোট, ছবি এবং ডেলিভারি টিকসহ রিয়েল-টাইম মেসেজিং।',
  featureDirectLink: 'ওয়ান-ট্যাপ কল লিংক',
  featureDirectLinkDesc: 'রুম লিংক শেয়ার করে যে কারও সাথে ভিডিও কল শুরু করুন।',
  tabChats: 'চ্যাট',
  tabCalls: 'কল',
  tabContacts: 'কন্টাক্ট',
  tabProfile: 'প্রোফাইল',
  searchPlaceholder: 'নাম বা ফোন নম্বর খুঁজুন...',
  online: 'অনলাইন',
  offline: 'অফলাইন',
  lastSeen: 'সর্বশেষ দেখা',
  typing: 'টাইপ করছেন...',
  audioCall: 'অডিও কল',
  videoCall: 'ভিডিও কল',
  newCall: 'নতুন কল',
  inviteFriends: 'ইনভাইট ও কল লিংক',
  copyLink: 'লিংক কপি',
  copied: 'কপি হয়েছে',
  noChatsTitle: 'এখনও কোনো চ্যাট নেই',
  noChatsDesc: 'চ্যাট শুরু করতে একটি কন্টাক্ট বাছাই করুন, নম্বর খুঁজুন বা কল লিংক শেয়ার করুন।',
  noCallsTitle: 'কোনো কল হিস্ট্রি নেই',
  noCallsDesc: 'আপনার অডিও এবং ভিডিও কলের তালিকা এখানে দেখা যাবে।',
  noContactsTitle: 'কোনো কন্টাক্ট নেই',
  noContactsDesc: 'ফোন নম্বর দিয়ে কন্টাক্ট যোগ করুন অথবা ইনভাইট লিংক পাঠান।',
  addContact: 'কন্টাক্ট যোগ করুন',
  addByPhone: 'কান্ট্রি কোডসহ ফোন নম্বর',
  addContactNameOptional: 'ডাকনাম (ঐচ্ছিক)',
  add: 'যোগ করুন',
  cancel: 'বাতিল',
  close: 'বন্ধ করুন',
  typeMessage: 'মেসেজ লিখুন...',
  send: 'পাঠান',
  recordingVoice: 'রেকর্ডিং',
  voiceMessage: 'ভয়েস মেসেজ',
  photoMessage: 'ছবি',
  calling: 'কল করা হচ্ছে...',
  ringing: 'রিং হচ্ছে...',
  incomingAudioCall: 'ইনকামিং অডিও কল',
  incomingVideoCall: 'ইনকামিং ভিডিও কল',
  connecting: 'যুক্ত হচ্ছে...',
  accept: 'রিসিভ করুন',
  decline: 'কাটুন',
  endCall: 'কল শেষ',
  mute: 'মিউট',
  unmute: 'আনমিউট',
  cameraOn: 'ক্যামেরা চালু',
  cameraOff: 'ক্যামেরা বন্ধ',
  switchCamera: 'ক্যামেরা ঘোরান',
  shareScreen: 'স্ক্রিন শেয়ার',
  stopSharing: 'শেয়ার বন্ধ',
  callEnded: 'কল শেষ হয়েছে',
  userOffline: 'এখন অফলাইনে আছেন',
  callDeclined: 'কল কেটে দেওয়া হয়েছে',
  callBusy: 'লাইন ব্যস্ত',
  missedCall: 'মিসড কল',
  outgoingCall: 'আউটগোয়িং কল',
  incomingCall: 'ইনকামিং কল',
  switchToVideo: 'ভিডিও',
  mediaErrorTitle: 'ক্যামেরা বা মাইক্রোফোন বন্ধ আছে',
  mediaErrorDesc: 'কথা বলার জন্য আপনার ব্রাউজার থেকে মাইক্রোফোন ও ক্যামেরার অনুমতি দিন।',
  retryMedia: 'আবার চেষ্টা করুন',
  continueAudioOnly: 'শুধু অডিও চালান',
  remoteMuted: 'মিউট আছেন',
  remoteCameraOff: 'ক্যামেরা বন্ধ',
  quickCallHubTitle: 'অডিও বা ভিডিও কল শুরু করুন',
  quickCallHubDesc: 'বাম পাশ থেকে কাউকে বেছে নিন, সরাসরি নম্বর ডায়াল করুন, অথবা কল রুম লিংক শেয়ার করুন।',
  instantRoomLabel: 'ইনস্ট্যান্ট কল রুম',
  createRoomCall: 'রুম লিংক তৈরি করুন',
  joinRoomPlaceholder: 'রুম কোড লিখুন (যেমন IMO-4821)',
  joinRoom: 'যুক্ত হন',
  waitingForPeer: 'অন্যজনের যুক্ত হওয়ার অপেক্ষায়...',
  shareRoomHint: 'অন্য ফোন বা ট্যাব থেকে সরাসরি কথা বলতে এই লিংকটি পাঠান।',
  testMicCamera: 'ক্যামেরা ও মাইক টেস্ট',
  stopTest: 'টেস্ট বন্ধ',
  micLevel: 'মাইক্রোফোন লেভেল',
  cameraPreview: 'ক্যামেরা প্রিভিউ',
  settingsTitle: 'প্রোফাইল ও সেটিংস',
  displayName: 'নাম',
  aboutStatus: 'অ্যাবাউট',
  saveChanges: 'সেভ করুন',
  saved: 'সেভ হয়েছে',
  languageLabel: 'ভাষা / Language',
  ringtoneSound: 'রিংটোন ও কল সাউন্ড',
  signOut: 'ফোন নম্বর পরিবর্তন করুন',
  registeredPeople: 'imo alpha-তে আছেন',
  callByNumber: 'নম্বর দিয়ে কল',
  enterPhoneToCall: 'ফোন নম্বর দিন (যেমন +88017...)',
  dial: 'কল করুন',
  personalLink: 'আপনার ব্যক্তিগত কল লিংক',
  leaveMessage: 'এর বদলে মেসেজ পাঠান',
  voiceNoteTooShort: 'ভয়েস রেকর্ডটি অনেক ছোট ছিল।',
  today: 'আজ',
  yesterday: 'গতকাল',
  openInNewTabHint: 'টিপ: অন্য একটি ফোন বা ব্রাউজার ট্যাবে নতুন নম্বর দিয়ে এই লিংকটি খুলে সরাসরি ২-ওয়ে কল টেস্ট করুন।',
};

export function getTranslations(lang: Language): Translations {
  return lang === 'bn' ? bn : en;
}
