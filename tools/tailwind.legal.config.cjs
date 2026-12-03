// Builds public_html/legal.css for privacy, terms and support (run: npm run build:css)
module.exports = {
  content: ['./public_html/privacy.html', './public_html/terms.html', './public_html/support.html'],
  theme: { extend: {} },
  plugins: [],
}
