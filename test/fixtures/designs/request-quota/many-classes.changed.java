import java.util.*;

public class Quota {
    private final int perCustomer;
    private final int seconds;
    private final Counter overall;
    private final Map<String, Counter> customers = new HashMap<>();

    public Quota(int perCustomer, int overall, int seconds) {
        this.perCustomer = perCustomer;
        this.seconds = seconds;
        this.overall = new PeriodCounter(overall, seconds);
    }

    public void setLimit(String customer, int limit) {
        customers.put(customer, new RollingCounter(limit, seconds));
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
        return customers.computeIfAbsent(customer, c -> new PeriodCounter(perCustomer, seconds));
    }
}

/** Counts calls up to a limit. */
interface Counter {
    int left(int second);

    void count(int second);
}

/** Every call counts for the same time after it was made. */
class RollingCounter implements Counter {
    private final int limit;
    private final int seconds;
    private final Deque<Integer> calls = new ArrayDeque<>();

    RollingCounter(int limit, int seconds) {
        this.limit = limit;
        this.seconds = seconds;
    }

    public int left(int second) {
        while (!calls.isEmpty() && calls.peek() + seconds <= second) calls.remove();
        return limit - calls.size();
    }

    public void count(int second) {
        calls.add(second);
    }
}

/** Starts again with every period. */
class PeriodCounter implements Counter {
    private final int limit;
    private final int seconds;
    private int period;
    private int used;

    PeriodCounter(int limit, int seconds) {
        this.limit = limit;
        this.seconds = seconds;
    }

    public int left(int second) {
        moveTo(second);
        return limit - used;
    }

    public void count(int second) {
        moveTo(second);
        used++;
    }

    private void moveTo(int second) {
        if (second / seconds == period) return;
        period = second / seconds;
        used = 0;
    }
}
