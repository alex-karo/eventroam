import type { PublicEdition } from "@/catalog/read/contracts";
import { placeName } from "@/components/catalog/format";
import { Icon } from "@/components/catalog/icons";
import { LocationMap } from "./location-map";
import styles from "./edition-location.module.css";

export function EditionLocation({
  edition,
  latitude,
  longitude,
}: Readonly<{ edition: PublicEdition; latitude: number; longitude: number }>) {
  const { coordinatePrecision, venueAddress, venueName } = edition;
  const area = placeName({ ...edition, venueName: null });
  const venue = venueName ?? area;
  const address = [venueAddress, venueName && area].filter(Boolean).join(", ");
  const approximate = coordinatePrecision !== "exact";

  return (
    <section id="location" aria-labelledby="edition-location-heading">
      <h2 id="edition-location-heading">Location</h2>
      <div className={styles.card}>
        <div className={styles.venue}>
          <Icon name="place" />
          <div>
            <p className={styles.venueName}>{venue}</p>
            {address && <p className="edition-venue-address">{address}</p>}
            {approximate && (
              <p className={styles.venueNote} id="edition-map-precision">
                Approximate location
              </p>
            )}
          </div>
        </div>
        <LocationMap
          latitude={latitude}
          longitude={longitude}
          precision={coordinatePrecision}
        />
        <div className={styles.mapFooter}>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={approximate ? "edition-map-precision" : undefined}
          >
            Open in Google Maps <Icon name="arrow-up-right" />
          </a>
        </div>
      </div>
    </section>
  );
}
