package com.banktracker.boasms;

import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

final class BankRpc {
    private static final String API = "https://ywplzexakisliebyjtyf.supabase.co/rest/v1/rpc/";
    private static final String PUBLISHABLE = "sb_publishable_nmA6IJsDGUVki5i0smS1Tg_MLXy5_wX";

    static Object rpc(String name, JSONObject args) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(API + name).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("apikey", PUBLISHABLE);
            connection.setRequestProperty("Content-Type","application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(args.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status == 204) return null;
            if (status != 200) throw new IOException();
            try (BufferedReader in = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder response = new StringBuilder();
                for (String line; (line=in.readLine())!=null;) response.append(line);
                return new JSONTokener(response.toString()).nextValue();
            }
        } finally { connection.disconnect(); }
    }
}
