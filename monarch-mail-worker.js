/**
 * This is the Cloudflare Worker for the Monarch Mail Backend.
 * (Corrected Version: Fixes SendGrid 500 Error by using the full 'personalizations' payload)
 */

// Define the origins allowed to make requests (your frontend)
const allowedOrigins = [
  'http://localhost:8080',      // Your local Apache server
  'http://127.0.0.1:8080',    // Your local Apache server
  'http://localhost:5500',      // Your test server (if you use one)
  'http://127.0.0.1:5500',    // Your test server (if you use one)
  'https://monarchdem.me'      // Your production domain
  // Add 'https://www.monarchdem.me' if you use the 'www' version
];

// Helper function to create CORS headers
const corsHeaders = (origin) => ({
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
});

// Handle CORS preflight (OPTIONS) requests
function handleOptions(request) {
  const origin = request.headers.get('Origin');
  if (allowedOrigins.includes(origin)) {
    return new Response(null, { headers: corsHeaders(origin) });
  } else {
    // Deny requests from other origins
    return new Response('Origin not allowed', { status: 403 });
  }
}

// Main fetch handler
export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight requests first
    if (request.method === 'OPTIONS') {
      return handleOptions(request);
    }

    // Only allow POST requests for the main logic
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    // Check the origin
    const origin = request.headers.get('Origin');
    if (!allowedOrigins.includes(origin)) {
      return new Response('CORS Error: Origin not allowed', { status: 403 });
    }

    // --- Main Logic: Try to send the email ---
    try {
      // 1. Get the form data
      const { name, email, message } = await request.json();

      // 2. Validate the data
      if (!name || !email || !message) {
        return new Response('Missing required form fields.', { 
          status: 400, 
          headers: corsHeaders(origin) 
        });
      }

      // 3. Get secrets from Worker environment variables
      const SENDGRID_API_KEY = env.SENDGRID_API_KEY;
      const EMAIL_USER = env.EMAIL_USER;
      const SENDGRID_VERIFIED_SENDER = env.SENDGRID_VERIFIED_SENDER;

      if (!SENDGRID_API_KEY || !EMAIL_USER || !SENDGRID_VERIFIED_SENDER) {
         console.error('Worker secrets are not set.');
         return new Response('Server configuration error.', { 
           status: 500, 
           headers: corsHeaders(origin) 
         });
      }

      // 4. *** THIS IS THE CORRECTED PART ***
      //    Prepare the email payload using the full SendGrid v3 API format.
      const msg = {
        personalizations: [
          {
            to: [{ email: EMAIL_USER }], // The email you're sending TO
            reply_to: { // Use 'reply_to' (with an underscore)
              email: email, // The visitor's email
              name: name      // The visitor's name
            }
          }
        ],
        from: {
          email: SENDGRID_VERIFIED_SENDER, // Your verified sender
          name: "Monarch Website" // The name that appears in the "From" field
        },
        subject: `New Contact Form Message from ${name} (Monarch Website)`,
        content: [
          {
            type: 'text/plain',
            value: `You received a new message from:\n\nName: ${name}\nEmail: ${email}\n\nMessage:\n${message}`
          }
        ]
      };
      // *** END OF CORRECTION ***

      // 5. Send the request to the SendGrid API
      const sendgridRequest = new Request('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(msg),
      });

      const sendgridResponse = await fetch(sendgridRequest);

      // 6. Check if SendGrid accepted the request
      if (!sendgridResponse.ok) {
        const errorBody = await sendgridResponse.text();
        console.error('SendGrid Error:', errorBody);
        throw new Error('SendGrid API request failed');
      }

      console.log(`Email sent successfully via SendGrid for ${email}`);
      
      // 7. Send the final "OK" response to your frontend
      return new Response('Message sent successfully!', { 
        status: 200, 
        headers: corsHeaders(origin) 
      });

    } catch (error) {
      console.error('Error in worker:', error);
      return new Response('An error occurred while sending the message.', { 
        status: 500, 
        headers: corsHeaders(origin) 
      });
    }
  },
};
