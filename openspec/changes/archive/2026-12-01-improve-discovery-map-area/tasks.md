# Tasks

## 1. First view

- [x] 1.1 Read and validate the Cloudflare country hint on the festival page.
  Check valid, missing, and unknown header values. Check the private page
  response in the HTTP smoke test. Document the Cloudflare setting in the
  deployment guide and the use of the country hint in the privacy policy.
- [x] 1.2 Use the hint in the initial map fit. Check a detected country with
  mapped festivals and one without. Check an explicit filter with results in
  more than one country, including the detected country. Check that a saved
  camera in a different country takes priority. Check the first view in the
  built-in Browser with the real map and a simulated Cloudflare header. Use a
  country fit that switches from the globe to the flat map. Check the area
  before any user movement.

## 2. Map area

- [x] 2.1 Report the bounds of the rectangle through the existing area event.
  Check the corners sent to Mapbox, the unwrapped longitude range, and the
  full map fallback. Run the existing tests for area updates and counts. In
  the built-in Browser, drag a location across the cut for a desktop panel
  and a mobile zoom control, then back into the rectangle. Update the project
  structure guide for follow mode.
