/**
 * Whether one of the phone apps shows this page, and marks it so. It has the main menu, the way back from the page it
 * opened, and what every page of Settings has in its More menu, so none of those is drawn here. The mark says nothing about
 * who is asking.
 */
export const isInPhoneApp = () => 'inApp' in document.documentElement.dataset
