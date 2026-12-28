const part = (degrees: number, ahead: string, behind: string) => `${Math.abs(degrees).toFixed(2)}° ${degrees < 0 ? behind : ahead}`;

/** "14.26° S, 23.91° E" */
export const latLng = ({ lat, lng }: { lat: number; lng: number }) => `${part(lat, "N", "S")}, ${part(lng, "E", "W")}`;
