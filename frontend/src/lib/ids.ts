/** Every row's ID is a UUID. Anything else in an address is a page that doesn't exist, not an error. */
export const isId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
