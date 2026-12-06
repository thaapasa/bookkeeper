# Brilliant design

This folder is a [Brilliant](https://brilliant.design) project. To edit it, open the folder in the
Brilliant app. Each `.bl` file is one canvas. Edit the canvases in the app, not as text, because the
app overwrites the files.

## Fonts

Before you open the project, install the font files in `design/fonts/` on your Mac: Inter and
Oswald, as variable fonts with their licenses. The app loads the same fonts from Google Fonts in
`index.html`, and uses Inter at the weights 400, 500, 600 and 700, and Oswald at 300 and 400. If you
don't install the fonts, Brilliant draws the text with a fallback font or at the wrong weights.

## Structure

- `Styles/default.ds`: the theme. It holds the design tokens for the light and dark modes.
- `Components/`: the master components. Each canvas matches a folder of UI components in the code:
  - `Component` holds the shared components in `src/client/ui/component/`.
  - `Design` holds the text and title components in `src/client/ui/design/`.
  - A canvas named after a feature, such as `Expense`, holds the components in the feature folder,
    such as `src/client/ui/expense/`.
  - `Primitives` holds the buttons, chips, and other parts that have no component of their own in the
    code.
- `Screens/`: one canvas per page or view. The routes are in `src/client/ui/layout/AppRouter.tsx`,
  and each page is in its feature folder in `src/client/ui/`, such as `SearchPage` in
  `src/client/ui/search/`. Each screen is a master component. Its dark version and its other states
  are instances of it, so they stay in sync with the light version. A page with a phone layout has a
  second master, 390 wide, named `<Page> · phone`.
- `Assets/`: the images that the canvases use, such as sample photos.
  - `Assets/Screenshots/`: screenshots of the running app, made with the demo data (see
    `bun demo-data` in the main `README.md`). Name each file after its page component and color
    scheme, such as `MonthlyExpensesPage-dark.webp`. Store them as lossless WebP files.
- `Explorations/`: design explorations, such as alternatives for a new feature. They are not kept in
  sync with the code and aren't a source for it.

## Images

To replace an image in `Assets/`, save it under a new name. Brilliant caches images by path, so a
new file under an old name keeps showing the old image.

## Keeping the design and the code in sync

The design follows the code by name:

- The app uses the Mantine theme in `src/client/ui/theme/mantineTheme.ts`. The token `color.X-N` is
  the CSS variable `--mantine-color-X-N`, with the same light and dark values. Use the semantic
  colors of the theme, `primary`, `neutral` and `surface`, and the comment at the top of the theme
  file for what each shade is for. The token `space.X` is the Mantine spacing size `X`, from `xs` to
  `xl`.
- A master component has the same name as its component in the code. Its variant axes match the
  props or the states that change how it looks.
- The sample texts are the Finnish texts of the app. The app has no translations file, so take the
  texts from the components.

When you change a color, a component, or a page in the code, change the design to match, and the
other way round.
