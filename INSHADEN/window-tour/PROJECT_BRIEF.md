# INSHADEN Window Tour — Project Brief

## Goal
An interactive 360° walkthrough of realistic US homes where visitors can look around living rooms, kitchens and bedrooms, move between rooms, and preview window-treatment styles.

## Brand and constraints
- INSHADEN — Smart Window Solutions.
- Audience: homeowners and renters in the United States.
- INSHADEN is an independent discovery/affiliate site; it does not manufacture, stock or ship products.
- Approved supplier scope in this project: BlindsMagic and EaseEase.
- Never invent prices, discounts, availability, ratings, warranties, compatibility, specifications, affiliate URLs or commission rates.
- Keep affiliate disclosure visible near recommendations and in the footer.
- Customer-facing copy must be natural US English; communicate with the owner in Spanish.
- Use realistic middle-class homes, not mansions or penthouses.
- Curtains and curtain tracks move sideways. Roller, cellular, zebra, Roman and bamboo shades move vertically. Venetian-blind slats rotate.
- Static GitHub Pages hosting; no build step. Respect reduced-motion preferences and accessibility.

## Tour contents in the project package
- Six panoramic scenes across two homes: living room, kitchen and bedroom for each home.
- Room-to-room navigation hotspots.
- Canvas-rendered shade/curtain overlays with open/close controls, slider and automatic demo.
- Styles include layered sheer + linen, sheer, linen, velvet, Roman, bamboo, zebra, roller, blackout roller and cellular.
- Scene data is stored in `scenes.json`.

## Known limitations
- The project notes that the tour had only been visually checked on a mocked WebGL canvas, not fully verified in a real browser or on mobile.
- Some window overlays were off-center due to estimated coordinates and panoramic distortion.
- The proposed next step was to create closed/half/open edited states from the original panoramas and crossfade between them, preserving all non-window pixels.
- Image and supplier-media usage rights were not confirmed. Obtain permission or approved affiliate media before public launch.

## Next steps
1. Integrate the tour into the INSHADEN site without breaking the existing scroll-controlled hero.
2. Host the viewer and its panorama assets together on GitHub Pages and replace any private artifact links with the final site URL.
3. Verify the full viewer in desktop and mobile browsers.
4. Confirm usage rights for all supplier and third-party media.
5. Add only owner-supplied affiliate URLs.
