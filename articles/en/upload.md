# How to tell if a website uploads your PDF

**Short answer:** open the tool, turn off your internet, and use it with a file you would not mind losing. If it still works, that job was done on your device. If it stops, the site needs a server, and your PDF probably goes there.

## The one-minute test

1. Open the PDF tool and wait for the page to finish loading.
2. Turn off the Wi-Fi. On a phone, use airplane mode.
3. Choose a test PDF, not a real contract, and run the tool.
4. If you get the new file, no server took part in making it.

This test has one gap. A page could do the work offline and still send the file when the connection comes back. The next test covers that.

## The network tab test

1. On a computer, press F12 and open the **Network** tab. On a Mac, press Option, Command and I.
2. Load the tool, then clear the list.
3. Choose a test PDF of a few megabytes and run the tool.
4. Look for a request that sends data, marked POST or PUT, with about the size of your file.

Small requests that only fetch parts of the page are normal. A request as heavy as your PDF is the upload.

## What the site's words mean

- **"Files are deleted after one hour"** means they were uploaded.
- **"Secure connection"** means nobody reads the file on the way. The site still receives it.
- **"Processed in your browser"** is a claim you can check with the two tests above.

## What these tests do not prove

They show what happened that time. A site can change tomorrow, and a browser extension can read pages on its own. For a very sensitive document, a program installed on a computer without internet is still the safest choice.

## How PageFang does on them

PageFang works without internet after the first visit, so the first test passes. In the second, you see the page load its own parts and no request with your document. The page also carries a rule that makes the browser refuse connections to any other server, and the [source code](https://github.com/felipebossolani/pagefang) is public.

Do not take our word for it. Run both tests on us.
