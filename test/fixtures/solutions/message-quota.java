import java.util.*;

class MessageQuota {
    private final int limit;
    private final int window;
    private final Map<String, Deque<Integer>> sent = new HashMap<>();

    public MessageQuota(int limit, int window) {
        this.limit = limit;
        this.window = window;
    }

    public boolean send(String customer, int second) {
        Deque<Integer> recent = sent.computeIfAbsent(customer, k -> new ArrayDeque<>());
        while (!recent.isEmpty() && recent.peekFirst() <= second - window) recent.pollFirst();
        if (recent.size() == limit) return false;
        recent.addLast(second);
        return true;
    }
}
