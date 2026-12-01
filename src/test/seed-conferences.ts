import { readCatalogTerms } from "@/catalog/read/taxonomy";
import { openDatabase } from "@/db/connection";
import { addConferenceFixtures } from "./conference-site-fixtures";
import { testFixtures } from "./fixtures";

const { client } = openDatabase(undefined, { fileMustExist: true });
try {
  client.transaction(() => {
    const loaded = client
      .prepare("SELECT 1 FROM events WHERE slug = ?")
      .get("fictional-cloud-qa");
    if (!loaded && readCatalogTerms(client, "it").length > 0) {
      addConferenceFixtures(testFixtures(client));
    }
  })();
} finally {
  client.close();
}
