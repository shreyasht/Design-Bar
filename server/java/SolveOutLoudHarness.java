// Calls the candidate's Java code with each test's input and prints what came back.
// The bridge (server/code-runner.mjs) compiles this next to Solution.java for every run.
//
// It never knows the expected answers: it reports results, and the app compares them.
// Reads one JSON object from standard input:
//   { "method": "twoSum", "tests": [ [[2,7,11],9], ... ] }            one call per test
//   { "className": "Cache", "tests": [ { "ops": [...], "args": [...] } ] }   a class to build and use
// Writes one line per test: the marker given as the first argument, then JSON.

import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class SolveOutLoudHarness {
    private static final int MAX_PRINTED = 4000;
    private static final int MAX_RESULT = 1_000_000;
    private static final int MAX_NODES = 500_000;

    public static void main(String[] args) throws Exception {
        String marker = args[0];
        long perTestMs = Long.parseLong(args[1]);
        PrintStream results = new PrintStream(System.out, true, "UTF-8");
        Map<?, ?> request = (Map<?, ?>) new Json(new String(System.in.readAllBytes(), StandardCharsets.UTF_8)).read();
        String className = request.get("className") == null ? "Solution" : (String) request.get("className");

        for (Object test : (List<?>) request.get("tests")) {
            Printed printed = new Printed();
            PrintStream capture = new PrintStream(printed, true, "UTF-8");
            System.setOut(capture);
            System.setErr(capture);
            Object[] answer = new Object[1];
            Throwable[] failure = new Throwable[1];
            Thread thread = new Thread(null, () -> {
                try {
                    answer[0] = test instanceof Map
                            ? useClass(className, (Map<?, ?>) test)
                            : callMethod(className, (String) request.get("method"), (List<?>) test);
                } catch (Throwable t) {
                    failure[0] = t instanceof InvocationTargetException && t.getCause() != null ? t.getCause() : t;
                }
            }, "test", 16L << 20);
            thread.setDaemon(true);
            long started = System.nanoTime();
            thread.start();
            thread.join(perTestMs);
            long ms = (System.nanoTime() - started) / 1_000_000;
            boolean stuck = thread.isAlive();

            StringBuilder line = new StringBuilder(marker).append("{\"ms\":").append(ms);
            if (stuck) line.append(",\"status\":\"timeout\"");
            else if (failure[0] != null) {
                line.append(",\"status\":\"error\",\"error\":");
                Json.write(explain(failure[0]), line);
            } else {
                line.append(",\"status\":\"ok\",\"output\":").append(answer[0]);
            }
            line.append(",\"printed\":");
            Json.write(printed.text(), line);
            results.println(line.append('}'));
            // A stuck thread can't be stopped safely, so the rest of the tests don't run.
            if (stuck) break;
        }
        results.flush();
        Runtime.getRuntime().halt(0);
    }

    // ---- calling the candidate's code ----

    private static String callMethod(String className, String name, List<?> args) throws Exception {
        Class<?> type = Class.forName(className);
        Method method = findMethod(type, name, args.size());
        Object[] values = convertAll(args, method.getGenericParameterTypes());
        Object target = Modifier.isStatic(method.getModifiers()) ? null : construct(type, new ArrayList<>());
        Object result = method.invoke(target, values);
        // A method that changes its input in place is judged on that input.
        return toJson(method.getReturnType() == void.class && values.length > 0 ? values[0] : result);
    }

    private static String useClass(String className, Map<?, ?> test) throws Exception {
        Class<?> type = Class.forName(className);
        List<?> ops = (List<?>) test.get("ops");
        List<?> args = (List<?>) test.get("args");
        List<Object> out = new ArrayList<>();
        Object target = null;
        for (int i = 0; i < ops.size(); i++) {
            List<?> given = (List<?>) args.get(i);
            if (i == 0) {
                target = construct(type, given);
                out.add(null);
                continue;
            }
            Method method = findMethod(type, (String) ops.get(i), given.size());
            out.add(method.invoke(target, convertAll(given, method.getGenericParameterTypes())));
        }
        return toJson(out);
    }

    private static Object construct(Class<?> type, List<?> args) throws Exception {
        for (Constructor<?> c : type.getDeclaredConstructors()) {
            if (c.getParameterCount() != args.size()) continue;
            c.setAccessible(true);
            return c.newInstance(convertAll(args, c.getGenericParameterTypes()));
        }
        throw new Mismatch(type.getName() + " needs a constructor with " + args.size() + " parameters");
    }

    private static Method findMethod(Class<?> type, String name, int count) {
        // Its own methods first, then what it gets from the classes and interfaces above it.
        for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
            for (Method m : c.getDeclaredMethods()) {
                if (m.getName().equals(name) && m.getParameterCount() == count && !m.isSynthetic() && !Modifier.isAbstract(m.getModifiers())) {
                    m.setAccessible(true);
                    return m;
                }
            }
        }
        for (Method m : type.getMethods()) {
            if (m.isDefault() && m.getName().equals(name) && m.getParameterCount() == count) {
                m.setAccessible(true);
                return m;
            }
        }
        throw new Mismatch("No method " + name + " with " + count + " parameter" + (count == 1 ? "" : "s") + " in class " + type.getName());
    }

    /** The tests couldn't call the code, as opposed to the code going wrong. */
    private static final class Mismatch extends RuntimeException {
        Mismatch(String message) {
            super(message);
        }
    }

    private static String explain(Throwable t) {
        if (t instanceof Mismatch) return t.getMessage();
        if (t instanceof ClassNotFoundException) return "No class named " + t.getMessage() + " in your code";
        String text = t.toString().replaceFirst("^java\\.(lang|util)\\.", "");
        for (StackTraceElement at : t.getStackTrace()) {
            if (!at.getClassName().matches("(java|javax|jdk|sun)\\..*|SolveOutLoudHarness.*")) return text + " (line " + at.getLineNumber() + ")";
        }
        return text;
    }

    // ---- JSON values to Java values and back ----

    private static Object[] convertAll(List<?> args, Type[] types) throws Exception {
        Object[] values = new Object[types.length];
        for (int i = 0; i < types.length; i++) values[i] = convert(args.get(i), types[i]);
        return values;
    }

    private static Object convert(Object value, Type type) throws Exception {
        if (type instanceof ParameterizedType) {
            ParameterizedType p = (ParameterizedType) type;
            Class<?> raw = (Class<?>) p.getRawType();
            if (raw.isAssignableFrom(ArrayList.class)) {
                List<Object> list = new ArrayList<>();
                for (Object item : (List<?>) value) list.add(convert(item, p.getActualTypeArguments()[0]));
                return list;
            }
            throw new Mismatch("Tests can't pass a " + type.getTypeName());
        }
        if (!(type instanceof Class)) return value;
        Class<?> c = (Class<?>) type;
        if (value == null) return null;
        if (c.isArray()) {
            List<?> list = (List<?>) value;
            Object array = Array.newInstance(c.getComponentType(), list.size());
            for (int i = 0; i < list.size(); i++) Array.set(array, i, convert(list.get(i), c.getComponentType()));
            return array;
        }
        if (value instanceof Number) {
            Number n = (Number) value;
            if (c == int.class || c == Integer.class) return n.intValue();
            if (c == long.class || c == Long.class) return n.longValue();
            if (c == double.class || c == Double.class) return n.doubleValue();
            if (c == float.class || c == Float.class) return n.floatValue();
            if (c == short.class || c == Short.class) return n.shortValue();
            if (c == byte.class || c == Byte.class) return n.byteValue();
        }
        if ((c == char.class || c == Character.class) && value instanceof String && ((String) value).length() == 1) {
            return ((String) value).charAt(0);
        }
        if (c.getSimpleName().equals("ListNode") && value instanceof List) return toLinkedList((List<?>) value, c);
        if (c.getSimpleName().equals("TreeNode") && value instanceof List) return toTree((List<?>) value, c);
        if (c == boolean.class || c.isInstance(value)) return value;
        throw new Mismatch("Can't use " + value + " as a " + c.getSimpleName());
    }

    private static Object node(Class<?> c, Object value) throws Exception {
        Object node;
        try {
            Constructor<?> empty = c.getDeclaredConstructor();
            empty.setAccessible(true);
            node = empty.newInstance();
        } catch (NoSuchMethodException e) {
            Constructor<?> one = c.getDeclaredConstructor(int.class);
            one.setAccessible(true);
            node = one.newInstance(0);
        }
        field(c, "val").set(node, ((Number) value).intValue());
        return node;
    }

    private static Field field(Class<?> c, String name) throws Exception {
        Field f = c.getDeclaredField(name);
        f.setAccessible(true);
        return f;
    }

    private static Object toLinkedList(List<?> values, Class<?> c) throws Exception {
        Object head = null;
        for (int i = values.size() - 1; i >= 0; i--) {
            Object node = node(c, values.get(i));
            field(c, "next").set(node, head);
            head = node;
        }
        return head;
    }

    /** Level by level, with null for a missing child. */
    private static Object toTree(List<?> values, Class<?> c) throws Exception {
        if (values.isEmpty() || values.get(0) == null) return null;
        Object root = node(c, values.get(0));
        Deque<Object> parents = new ArrayDeque<>();
        parents.add(root);
        for (int i = 1; i < values.size() && !parents.isEmpty(); ) {
            Object parent = parents.poll();
            for (String side : new String[] {"left", "right"}) {
                if (i < values.size() && values.get(i) != null) {
                    Object child = node(c, values.get(i));
                    field(c, side).set(parent, child);
                    parents.add(child);
                }
                i++;
            }
        }
        return root;
    }

    private static String toJson(Object value) throws Exception {
        StringBuilder out = new StringBuilder();
        write(value, out);
        return out.toString();
    }

    private static void write(Object value, StringBuilder out) throws Exception {
        if (out.length() > MAX_RESULT) throw new Mismatch("The result is too long to show");
        if (value != null && value.getClass().isArray()) {
            List<Object> items = new ArrayList<>();
            for (int i = 0; i < Array.getLength(value); i++) items.add(Array.get(value, i));
            writeList(items, out);
        } else if (value instanceof Collection) {
            writeList((Collection<?>) value, out);
        } else if (value instanceof Map) {
            out.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> e : ((Map<?, ?>) value).entrySet()) {
                if (!first) out.append(',');
                first = false;
                Json.write(String.valueOf(e.getKey()), out);
                out.append(':');
                write(e.getValue(), out);
            }
            out.append('}');
        } else if (value != null && value.getClass().getSimpleName().equals("ListNode")) {
            List<Object> items = new ArrayList<>();
            for (Object n = value; n != null; n = field(n.getClass(), "next").get(n)) {
                items.add(field(n.getClass(), "val").get(n));
                if (items.size() > MAX_NODES) throw new Mismatch("The linked list never ends");
            }
            writeList(items, out);
        } else if (value != null && value.getClass().getSimpleName().equals("TreeNode")) {
            writeList(treeLevels(value), out);
        } else {
            Json.write(value, out);
        }
    }

    private static List<Object> treeLevels(Object root) throws Exception {
        List<Object> items = new ArrayList<>();
        List<Object> level = new ArrayList<>();
        level.add(root);
        while (level.stream().anyMatch(n -> n != null)) {
            List<Object> next = new ArrayList<>();
            for (Object n : level) {
                items.add(n == null ? null : field(n.getClass(), "val").get(n));
                if (n == null) continue;
                next.add(field(n.getClass(), "left").get(n));
                next.add(field(n.getClass(), "right").get(n));
                if (items.size() > MAX_NODES) throw new Mismatch("The tree never ends");
            }
            level = next;
        }
        while (!items.isEmpty() && items.get(items.size() - 1) == null) items.remove(items.size() - 1);
        return items;
    }

    private static void writeList(Collection<?> items, StringBuilder out) throws Exception {
        out.append('[');
        boolean first = true;
        for (Object item : items) {
            if (!first) out.append(',');
            first = false;
            write(item, out);
        }
        out.append(']');
    }

    /** What the candidate's code printed, cut off when it's long. */
    private static final class Printed extends OutputStream {
        private final ByteArrayOutputStream kept = new ByteArrayOutputStream();
        private boolean cut;

        @Override
        public synchronized void write(int b) {
            if (kept.size() < MAX_PRINTED) kept.write(b);
            else cut = true;
        }

        synchronized String text() {
            return new String(kept.toByteArray(), StandardCharsets.UTF_8) + (cut ? "\n... (cut)" : "");
        }
    }

    /** Just enough JSON for test inputs and results. */
    private static final class Json {
        private final String text;
        private int at;

        Json(String text) {
            this.text = text;
        }

        Object read() {
            skipSpace();
            char c = text.charAt(at);
            if (c == '{') {
                Map<String, Object> map = new LinkedHashMap<>();
                at++;
                for (skipSpace(); text.charAt(at) != '}'; skipSpace()) {
                    if (text.charAt(at) == ',') at++;
                    skipSpace();
                    String key = string();
                    skipSpace();
                    at++; // the colon
                    map.put(key, read());
                }
                at++;
                return map;
            }
            if (c == '[') {
                List<Object> list = new ArrayList<>();
                at++;
                for (skipSpace(); text.charAt(at) != ']'; skipSpace()) {
                    if (text.charAt(at) == ',') at++;
                    list.add(read());
                }
                at++;
                return list;
            }
            if (c == '"') return string();
            int start = at;
            while (at < text.length() && ",]} \n\r\t".indexOf(text.charAt(at)) < 0) at++;
            String word = text.substring(start, at);
            if (word.equals("null")) return null;
            if (word.equals("true") || word.equals("false")) return word.equals("true");
            return word.matches("-?\\d{1,18}") ? (Number) Long.parseLong(word) : (Number) Double.parseDouble(word);
        }

        private void skipSpace() {
            while (at < text.length() && Character.isWhitespace(text.charAt(at))) at++;
        }

        private String string() {
            StringBuilder out = new StringBuilder();
            for (at++; text.charAt(at) != '"'; at++) {
                char c = text.charAt(at);
                if (c != '\\') {
                    out.append(c);
                    continue;
                }
                c = text.charAt(++at);
                if (c == 'u') {
                    out.append((char) Integer.parseInt(text.substring(at + 1, at + 5), 16));
                    at += 4;
                } else {
                    int i = "nrtbf".indexOf(c);
                    out.append(i < 0 ? c : "\n\r\t\b\f".charAt(i));
                }
            }
            at++;
            return out.toString();
        }

        static void write(Object value, StringBuilder out) {
            if (value == null || value instanceof Boolean || value instanceof Integer || value instanceof Long
                    || value instanceof Short || value instanceof Byte) {
                out.append(value);
                return;
            }
            if (value instanceof Number && !Double.isNaN(((Number) value).doubleValue()) && !Double.isInfinite(((Number) value).doubleValue())) {
                out.append(((Number) value).doubleValue());
                return;
            }
            out.append('"');
            for (char c : String.valueOf(value).toCharArray()) {
                if (c == '"' || c == '\\') out.append('\\').append(c);
                else if (c < 0x20 || c > 0x7e) out.append(String.format("\\u%04x", (int) c));
                else out.append(c);
            }
            out.append('"');
        }
    }
}
