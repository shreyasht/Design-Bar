import java.util.*;

public class Quota {
    private final int perCustomer;
    private final int seconds;
    private final Counter overall;
    private final Map<String, Counter> customers = new HashMap<>();

    public Quota(int perCustomer, int overall, int seconds) {
        this.perCustomer = perCustomer;
        this.seconds = seconds;
        this.overall = new Counter(overall, seconds);
    }

    public void setLimit(String customer, int limit) {
        customers.put(customer, new Counter(limit, seconds));
    }

    public boolean allow(String customer, int second) {
        if (left(customer, second) == 0) return false;
        counterOf(customer).count(second);
        overall.count(second);
        return true;
    }

    public int left(String customer, int second) {
        return Math.min(counterOf(customer).left(second), overall.left(second));
    }

    private Counter counterOf(String customer) {
        return customers.computeIfAbsent(customer, c -> new Counter(perCustomer, seconds));
    }
}

/** Counts calls up to a limit, and starts again with every period. */
class Counter {
    private final int limit;
    private final int seconds;
    private int period;
    private int used;

    Counter(int limit, int seconds) {
        this.limit = limit;
        this.seconds = seconds;
    }

    int left(int second) {
        moveTo(second);
        return limit - used;
    }

    void count(int second) {
        moveTo(second);
        used++;
    }

    private void moveTo(int second) {
        if (second / seconds == period) return;
        period = second / seconds;
        used = 0;
    }
}
